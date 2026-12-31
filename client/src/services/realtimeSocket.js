const messageListeners = new Set();
const statusListeners = new Set();
const reconnectListeners = new Set();

let ws = null;
let currentStatus = 'connecting';
let reconnectTimer = null;
let pingTimer = null;
let serverlessPollTimer = null;
let reconnectAttempts = 0;
let consecutiveHandshakeFailures = 0;
let hadConnectedOnce = false;
let browserHooksAttached = false;
let useServerlessSync = false;
let capabilityProbePromise = null;
let lastWakeSyncAt = 0;

function hasActiveSubscribers() {
  return (
    messageListeners.size > 0 ||
    statusListeners.size > 0 ||
    reconnectListeners.size > 0
  );
}

function notifyStatus(nextStatus) {
  if (currentStatus === nextStatus) return;
  currentStatus = nextStatus;
  for (const cb of statusListeners) {
    try {
      cb(nextStatus);
    } catch {
      // Ignore subscriber error
    }
  }
}

function notifyEvent(payload) {
  for (const cb of messageListeners) {
    try {
      cb(payload);
    } catch {
      // Ignore subscriber error
    }
  }
}

function notifyReconnect() {
  for (const cb of reconnectListeners) {
    try {
      cb();
    } catch {
      // Ignore subscriber error
    }
  }
}

function clearTimers() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  if (serverlessPollTimer) {
    clearTimeout(serverlessPollTimer);
    serverlessPollTimer = null;
  }
}

function scheduleServerlessSync() {
  if (serverlessPollTimer) {
    clearTimeout(serverlessPollTimer);
    serverlessPollTimer = null;
  }
  if (!hasActiveSubscribers() || !useServerlessSync) return;

  const isVisible =
    typeof document === 'undefined' || document.visibilityState === 'visible';
  const intervalMs = isVisible ? 6500 : 20000;

  serverlessPollTimer = setTimeout(() => {
    if (!hasActiveSubscribers() || !useServerlessSync) return;
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      notifyReconnect();
    }
    scheduleServerlessSync();
  }, intervalMs);
}

function activateServerlessSyncMode() {
  useServerlessSync = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  if (ws) {
    try {
      ws.close();
    } catch {
      // Ignore close error
    }
    ws = null;
  }
  notifyStatus('live');
  scheduleServerlessSync();
}

async function detectWebSocketSupport() {
  if (useServerlessSync) return false;
  if (capabilityProbePromise) return capabilityProbePromise;

  capabilityProbePromise = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch('/api/health', {
          credentials: 'include',
          signal: controller.signal,
        });
        if (!res.ok) return true;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return false;
        const json = await res.json();
        return json?.supportsWebSocket !== false;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return true;
    }
  })();

  return capabilityProbePromise;
}

function startPingLoop(socket) {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify({ type: 'ping' }));
      } catch {
        // Ignore send error
      }
    }
  }, 18000);
}

function ensureBrowserHooks() {
  if (browserHooksAttached || typeof window === 'undefined') return;
  browserHooksAttached = true;

  const wakeAndSync = () => {
    if (!hasActiveSubscribers()) return;

    const now = Date.now();
    const shouldFireSync = now - lastWakeSyncAt > 1800;
    if (shouldFireSync) {
      lastWakeSyncAt = now;
      notifyReconnect();
    }

    if (useServerlessSync) {
      notifyStatus('live');
      scheduleServerlessSync();
      return;
    }

    if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      ensureSocketConnected();
    } else if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'ping' }));
      } catch {
        // Ignore
      }
    }
  };

  window.addEventListener('online', wakeAndSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      wakeAndSync();
    } else if (useServerlessSync) {
      scheduleServerlessSync();
    }
  });
}

async function ensureSocketConnected() {
  if (typeof window === 'undefined') return;
  ensureBrowserHooks();

  if (!hasActiveSubscribers()) return;

  if (useServerlessSync) {
    notifyStatus('live');
    scheduleServerlessSync();
    return;
  }

  const wsSupported = await detectWebSocketSupport();
  if (!hasActiveSubscribers()) return;

  if (!wsSupported) {
    activateServerlessSyncMode();
    return;
  }

  if (
    ws &&
    (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  let token = '';
  try {
    token =
      sessionStorage.getItem('mu_session_token_v1') ||
      localStorage.getItem('mu_session_token_v1') ||
      '';
  } catch {
    token = '';
  }
  const wsUrl = token
    ? `${protocol}//${window.location.host}/ws/messages?token=${encodeURIComponent(token)}`
    : `${protocol}//${window.location.host}/ws/messages`;

  try {
    notifyStatus(reconnectAttempts > 0 ? 'reconnecting' : 'connecting');
    const socket = new WebSocket(wsUrl);
    let openedThisAttempt = false;
    ws = socket;

    socket.onopen = () => {
      openedThisAttempt = true;
      consecutiveHandshakeFailures = 0;
      const wasReconnect = hadConnectedOnce;
      hadConnectedOnce = true;
      reconnectAttempts = 0;
      notifyStatus('live');
      startPingLoop(socket);
      if (wasReconnect) {
        notifyReconnect();
      }
    };

    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload?.type === 'pong') return;
        if (payload?.type === 'connected') {
          notifyStatus('live');
        }
        notifyEvent(payload);
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onclose = () => {
      if (ws === socket) ws = null;
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (!hasActiveSubscribers()) return;

      if (!openedThisAttempt && !hadConnectedOnce) {
        consecutiveHandshakeFailures += 1;
        if (consecutiveHandshakeFailures >= 2) {
          activateServerlessSyncMode();
          return;
        }
      }

      notifyStatus('reconnecting');
      reconnectAttempts += 1;
      // Exponential backoff (1s -> 2s -> 4s -> 8s -> 15s max) prevents disconnect storms
      const delay = Math.min(15000, 1000 * Math.pow(2, Math.min(reconnectAttempts - 1, 4)));
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        ensureSocketConnected();
      }, delay);
    };

    socket.onerror = () => {
      if (!openedThisAttempt && !hadConnectedOnce && consecutiveHandshakeFailures >= 1) {
        return;
      }
      notifyStatus('reconnecting');
    };
  } catch {
    activateServerlessSyncMode();
  }
}

export function subscribePortalRealtime({ onEvent, onStatus, onReconnect } = {}) {
  if (onEvent) messageListeners.add(onEvent);
  if (onStatus) {
    statusListeners.add(onStatus);
    onStatus(useServerlessSync ? 'live' : currentStatus);
  }
  if (onReconnect) reconnectListeners.add(onReconnect);
  ensureSocketConnected();

  return () => {
    if (onEvent) messageListeners.delete(onEvent);
    if (onStatus) statusListeners.delete(onStatus);
    if (onReconnect) reconnectListeners.delete(onReconnect);
    if (!hasActiveSubscribers()) {
      clearTimers();
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        ws = null;
      }
    }
  };
}

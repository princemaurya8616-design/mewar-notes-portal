const messageListeners = new Set();
const statusListeners = new Set();
const reconnectListeners = new Set();

let ws = null;
let currentStatus = 'connecting';
let reconnectTimer = null;
let pingTimer = null;
let reconnectAttempts = 0;
let hadConnectedOnce = false;
let browserHooksAttached = false;

function notifyStatus(nextStatus) {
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
    if (messageListeners.size === 0 && statusListeners.size === 0 && reconnectListeners.size === 0) {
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
    notifyReconnect();
  };

  window.addEventListener('online', wakeAndSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      wakeAndSync();
    }
  });
}

function ensureSocketConnected() {
  if (typeof window === 'undefined') return;
  ensureBrowserHooks();

  if (
    ws &&
    (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }
  if (
    messageListeners.size === 0 &&
    statusListeners.size === 0 &&
    reconnectListeners.size === 0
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
    ws = socket;

    socket.onopen = () => {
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
      if (
        messageListeners.size === 0 &&
        statusListeners.size === 0 &&
        reconnectListeners.size === 0
      ) {
        return;
      }
      notifyStatus('reconnecting');
      reconnectAttempts += 1;
      const delay = Math.min(1800, 300 + reconnectAttempts * 300);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        ensureSocketConnected();
      }, delay);
    };

    socket.onerror = () => {
      notifyStatus('reconnecting');
    };
  } catch {
    notifyStatus('reconnecting');
  }
}

export function subscribePortalRealtime({ onEvent, onStatus, onReconnect } = {}) {
  if (onEvent) messageListeners.add(onEvent);
  if (onStatus) {
    statusListeners.add(onStatus);
    onStatus(currentStatus);
  }
  if (onReconnect) reconnectListeners.add(onReconnect);
  ensureSocketConnected();

  return () => {
    if (onEvent) messageListeners.delete(onEvent);
    if (onStatus) statusListeners.delete(onStatus);
    if (onReconnect) reconnectListeners.delete(onReconnect);
    if (
      messageListeners.size === 0 &&
      statusListeners.size === 0 &&
      reconnectListeners.size === 0
    ) {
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

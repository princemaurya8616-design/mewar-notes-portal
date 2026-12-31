const messageListeners = new Set();
const statusListeners = new Set();

let ws = null;
let currentStatus = 'connecting';
let reconnectTimer = null;
let reconnectAttempts = 0;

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

function ensureSocketConnected() {
  if (typeof window === 'undefined') return;
  if (
    ws &&
    (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }
  if (messageListeners.size === 0 && statusListeners.size === 0) {
    return;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws/messages`;

  try {
    notifyStatus(reconnectAttempts > 0 ? 'reconnecting' : 'connecting');
    const socket = new WebSocket(wsUrl);
    ws = socket;

    socket.onopen = () => {
      reconnectAttempts = 0;
      notifyStatus('live');
    };

    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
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
      if (messageListeners.size === 0 && statusListeners.size === 0) return;
      notifyStatus('reconnecting');
      reconnectAttempts += 1;
      const delay = Math.min(2500, 600 + reconnectAttempts * 400);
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

export function subscribePortalRealtime({ onEvent, onStatus } = {}) {
  if (onEvent) messageListeners.add(onEvent);
  if (onStatus) {
    statusListeners.add(onStatus);
    onStatus(currentStatus);
  }
  ensureSocketConnected();

  return () => {
    if (onEvent) messageListeners.delete(onEvent);
    if (onStatus) statusListeners.delete(onStatus);
    if (messageListeners.size === 0 && statusListeners.size === 0) {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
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

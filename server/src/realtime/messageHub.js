import { WebSocket, WebSocketServer } from 'ws';
import { isAllowedAppOrigin } from '../config/env.js';
import { resolvePortalActor } from '../middleware/auth.js';

const clients = new Set();
let wss = null;

function normDept(val) {
  const s = String(val || '').trim().toUpperCase();
  return s || null;
}

function canClientReceiveNotice(actor, notice) {
  if (!actor || !notice) return false;
  const noticeDept = normDept(notice.department_code);
  const actorDept = normDept(actor.departmentCode);
  if (actor.userType === 'student') {
    if (notice.audience !== 'both') return false;
    return !noticeDept || noticeDept === actorDept;
  }
  if (actor.role === 'chief_admin') return true;
  if (!noticeDept) return true;
  return noticeDept === actorDept;
}

function canClientReceiveMessage(actor, message) {
  if (!actor || !message) return false;
  if (actor.role === 'chief_admin') return true;
  const msgDept = normDept(message.department_code);
  const actorDept = normDept(actor.departmentCode);
  if (!msgDept) return true;
  return msgDept === actorDept;
}

export function attachRealtimeServer(httpServer) {
  if (wss) return wss;

  wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });

  httpServer.on('upgrade', async (req, socket, head) => {
    try {
      const urlPath = (req.url || '').split('?')[0];
      if (urlPath !== '/ws/messages') {
        return;
      }

      const origin = req.headers.origin;
      const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      if (
        secFetchSite === 'cross-site' ||
        (origin &&
          !isAllowedAppOrigin(
            origin,
            req.headers.host,
            req.headers['x-forwarded-host']
          ))
      ) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const actor = await resolvePortalActor(req);
      if (!actor) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.actor = actor;
        ws.isAlive = true;
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.send(
      JSON.stringify({
        type: 'connected',
        role: ws.actor?.role,
        departmentCode: ws.actor?.departmentCode || null,
        serverTime: Date.now(),
      })
    );

    ws.on('message', (raw) => {
      ws.isAlive = true;
      try {
        const msg = JSON.parse(String(raw || ''));
        if (msg?.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // Ignore non-JSON frames
      }
    });

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('close', () => {
      clients.delete(ws);
    });

    ws.on('error', () => {
      clients.delete(ws);
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (client.isAlive === false) {
        clients.delete(client);
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 15000);

  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}

export function broadcastMessageCreated(message) {
  const payload = JSON.stringify({ type: 'message_created', message });
  for (const client of clients) {
    if (
      client.readyState === WebSocket.OPEN &&
      canClientReceiveMessage(client.actor, message)
    ) {
      client.send(payload);
    }
  }
}

export function broadcastMessageUpdated(message) {
  const payload = JSON.stringify({ type: 'message_updated', message });
  for (const client of clients) {
    if (
      client.readyState === WebSocket.OPEN &&
      canClientReceiveMessage(client.actor, message)
    ) {
      client.send(payload);
    }
  }
}

export function broadcastMessageDeleted(id, departmentCode = null) {
  const payload = JSON.stringify({
    type: 'message_deleted',
    id,
    departmentCode,
  });
  for (const client of clients) {
    if (
      client.readyState === WebSocket.OPEN &&
      (!departmentCode ||
        client.actor?.role === 'chief_admin' ||
        client.actor?.departmentCode === departmentCode)
    ) {
      client.send(payload);
    }
  }
}

export function broadcastMessagesSeen(counts = {}) {
  if (!counts || Object.keys(counts).length === 0) return;
  const payload = JSON.stringify({
    type: 'messages_seen',
    counts,
  });
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

export function broadcastNoticeCreated(notice) {
  const payload = JSON.stringify({ type: 'notice_created', notice });
  for (const client of clients) {
    if (
      client.readyState === WebSocket.OPEN &&
      canClientReceiveNotice(client.actor, notice)
    ) {
      client.send(payload);
    }
  }
}

export function broadcastNoticeDeleted(id, departmentCode = null) {
  const payload = JSON.stringify({
    type: 'notice_deleted',
    id,
    departmentCode,
  });
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

export function broadcastDepartmentEvent(type, departmentCode = null, data = {}) {
  const payload = JSON.stringify({
    type,
    departmentCode,
    ...data,
  });
  for (const client of clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    const isChief = client.actor?.role === 'chief_admin';
    const matchesDept =
      !departmentCode ||
      departmentCode === 'GEN' ||
      departmentCode === 'ALL' ||
      client.actor?.departmentCode === departmentCode ||
      client.actor?.userType === 'staff';
    if (isChief || matchesDept) {
      client.send(payload);
    }
  }
}

import { WebSocket, WebSocketServer } from 'ws';
import { resolvePortalActor } from '../middleware/auth.js';

const clients = new Set();
let wss = null;

function canClientReceiveNotice(actor, notice) {
  if (!actor || !notice) return false;
  if (actor.userType === 'student') {
    if (notice.audience !== 'both') return false;
    return !notice.department_code || notice.department_code === actor.departmentCode;
  }
  if (actor.role === 'chief_admin') return true;
  if (!notice.department_code) return true;
  return notice.department_code === actor.departmentCode;
}

function canClientReceiveMessage(actor, message) {
  if (!actor || !message) return false;
  if (actor.role === 'chief_admin') return true;
  if (!message.department_code) return true;
  return message.department_code === actor.departmentCode;
}

export function attachRealtimeServer(httpServer) {
  if (wss) return wss;

  wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', async (req, socket, head) => {
    try {
      const urlPath = (req.url || '').split('?')[0];
      if (urlPath !== '/ws/messages') {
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
      })
    );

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
  }, 30000);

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

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../services/api.js';
import { subscribePortalRealtime } from '../services/realtimeSocket.js';
import { isImageFileLike, prepareFileForUpload } from '../utils/fileUpload.js';

const CHAT_CACHE_KEY = 'mu_realtime_channel_v1';

function readChatCache() {
  try {
    const raw = sessionStorage.getItem(CHAT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.messages)) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeChatCache(payload) {
  try {
    sessionStorage.setItem(
      CHAT_CACHE_KEY,
      JSON.stringify({
        actor: payload.actor || null,
        canPost: Boolean(payload.canPost),
        canSendNotice: Boolean(payload.canSendNotice),
        canSendEmergency: Boolean(payload.canSendEmergency),
        messages: (payload.messages || []).slice(-60),
        notices: payload.notices || [],
      })
    );
  } catch {
    // Ignore storage errors
  }
}

function mergeByIdSorted(list, incoming, sortKey = 'created_at', ascending = true) {
  if (!incoming || !incoming.id) return list;
  const exists = list.some((item) => item.id === incoming.id);
  const next = exists
    ? list.map((item) => (item.id === incoming.id ? incoming : item))
    : [...list, incoming];

  return next.sort((a, b) => {
    const tA = new Date(a[sortKey] || 0).getTime();
    const tB = new Date(b[sortKey] || 0).getTime();
    return ascending ? tA - tB : tB - tA;
  });
}

async function postMessageWithRetry(requestInit) {
  try {
    return await apiRequest('/messages', requestInit);
  } catch (err) {
    // Retry once on transient mobile network / fetch interruption
    if (err instanceof TypeError || /failed to fetch/i.test(err?.message || '')) {
      await new Promise((r) => setTimeout(r, 260));
      return apiRequest('/messages', requestInit);
    }
    throw err;
  }
}

export function useRealtimeMessages() {
  const initialCache = readChatCache();
  const [actor, setActor] = useState(() => initialCache?.actor || null);
  const [canPost, setCanPost] = useState(() => Boolean(initialCache?.canPost));
  const [canSendNotice, setCanSendNotice] = useState(() =>
    Boolean(initialCache?.canSendNotice)
  );
  const [canSendEmergency, setCanSendEmergency] = useState(() =>
    Boolean(initialCache?.canSendEmergency)
  );
  const [messages, setMessages] = useState(() => initialCache?.messages || []);
  const [notices, setNotices] = useState(() => initialCache?.notices || []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [error, setError] = useState('');
  const [wsStatus, setWsStatus] = useState('connecting');

  const mountedRef = useRef(true);
  const actorRef = useRef(actor);
  actorRef.current = actor;

  const refresh = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest('/messages');
      if (!mountedRef.current) return;
      setActor(res.actor || null);
      setCanPost(Boolean(res.canPost));
      setCanSendNotice(Boolean(res.canSendNotice));
      setCanSendEmergency(Boolean(res.canSendEmergency));
      setMessages(res.messages || []);
      setNotices(res.notices || []);
      setError('');
      writeChatCache(res);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err.message || 'Failed to load notifications and messages.');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    refresh({ silent: Boolean(readChatCache()) });

    const unsubscribe = subscribePortalRealtime({
      onStatus: (status) => {
        if (mountedRef.current) setWsStatus(status);
      },
      onEvent: (payload) => {
        if (!mountedRef.current || !payload) return;
        if (payload.type === 'message_created' && payload.message) {
          setMessages((prev) =>
            mergeByIdSorted(prev, payload.message, 'created_at', true)
          );
          return;
        }
        if (payload.type === 'message_deleted' && payload.id) {
          setMessages((prev) => prev.filter((m) => m.id !== payload.id));
          return;
        }
        if (payload.type === 'notice_created' && payload.notice) {
          setNotices((prev) =>
            mergeByIdSorted(prev, payload.notice, 'created_at', false)
          );
          return;
        }
        if (payload.type === 'notice_deleted' && payload.id) {
          setNotices((prev) => prev.filter((n) => n.id !== payload.id));
        }
      },
    });

    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, [refresh]);

  const sendMessage = useCallback(
    async ({
      body = '',
      linkUrl = '',
      file = null,
      messageType = 'text',
      departmentCode = null,
    }) => {
      const currentActor = actorRef.current;
      const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const isImageFile = isImageFileLike(file);
      const localPreviewUrl =
        isImageFile && typeof URL !== 'undefined'
          ? URL.createObjectURL(file)
          : null;

      const optimisticMsg = {
        id: tempId,
        _optimistic: true,
        department_code: departmentCode || currentActor?.departmentCode || null,
        sender_staff_id: currentActor?.id || 'me',
        sender_name: currentActor?.displayName || 'Sending...',
        sender_role: currentActor?.role || 'teacher',
        message_type: messageType,
        body: body.trim() || null,
        link_url: linkUrl.trim() || null,
        attachment_url: localPreviewUrl,
        attachment_name: file?.name || null,
        attachment_kind: file ? (isImageFile ? 'image' : 'file') : null,
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, optimisticMsg]);

      try {
        let res;
        if (file) {
          const preparedFile = await prepareFileForUpload(file);

          const formData = new FormData();
          formData.append('body', body.trim());
          formData.append('linkUrl', linkUrl.trim());
          formData.append('messageType', messageType);
          if (departmentCode) {
            formData.append('departmentCode', departmentCode);
          }
          formData.append(
            'file',
            preparedFile,
            preparedFile?.name || file?.name || 'attachment'
          );

          res = await postMessageWithRetry({
            method: 'POST',
            body: formData,
          });
        } else {
          res = await postMessageWithRetry({
            method: 'POST',
            body: JSON.stringify({
              body: body.trim(),
              linkUrl: linkUrl.trim(),
              messageType,
              departmentCode: departmentCode || undefined,
            }),
          });
        }

        if (res?.message) {
          setMessages((prev) => {
            const withoutTemp = prev.filter((m) => m.id !== tempId);
            return mergeByIdSorted(withoutTemp, res.message, 'created_at', true);
          });
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
        }

        return res?.message;
      } catch (err) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        throw err;
      } finally {
        if (localPreviewUrl && typeof URL !== 'undefined') {
          // Slight delay avoids thumbnail flicker while remote image loads
          setTimeout(() => URL.revokeObjectURL(localPreviewUrl), 1500);
        }
      }
    },
    []
  );

  const deleteMessage = useCallback(async (id) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    await apiRequest(`/messages/${id}`, { method: 'DELETE' });
  }, []);

  const mergeNotice = useCallback((notice) => {
    setNotices((prev) => mergeByIdSorted(prev, notice, 'created_at', false));
  }, []);

  const removeNotice = useCallback((id) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  return {
    actor,
    canPost,
    canSendNotice,
    canSendEmergency,
    messages,
    notices,
    loading,
    error,
    wsStatus,
    refresh,
    sendMessage,
    deleteMessage,
    mergeNotice,
    removeNotice,
  };
}

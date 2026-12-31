import { isUsingMockDatabase, supabaseAdmin } from '../config/supabase.js';

const PORTAL_MSG_SEEN_ACTION = '__PORTAL_MSG_SEEN__';

// messageId -> Set<viewerKey>
const seenMap = new Map();
let hydrated = false;
let hydratingPromise = null;

function buildViewerKey(actor) {
  if (!actor?.id) return null;
  const kind = actor.userType === 'student' ? 'student' : 'staff';
  return `${kind}:${actor.id}`;
}

export async function ensureSeenHydrated() {
  if (hydrated) return;
  if (hydratingPromise) {
    await hydratingPromise;
    return;
  }

  hydratingPromise = (async () => {
    try {
      if (isUsingMockDatabase()) {
        hydrated = true;
        return;
      }

      const { data: rows, error } = await supabaseAdmin
        .from('audit_logs')
        .select('target_id, metadata')
        .eq('action', PORTAL_MSG_SEEN_ACTION)
        .order('created_at', { ascending: false })
        .limit(800);

      if (error || !Array.isArray(rows)) {
        hydrated = true;
        return;
      }

      for (const row of rows) {
        const viewerKey = row?.target_id;
        const msgIds = Array.isArray(row?.metadata?.messageIds)
          ? row.metadata.messageIds
          : [];
        if (!viewerKey || msgIds.length === 0) continue;

        for (const msgId of msgIds) {
          if (typeof msgId !== 'string' || !msgId) continue;
          let set = seenMap.get(msgId);
          if (!set) {
            set = new Set();
            seenMap.set(msgId, set);
          }
          set.add(viewerKey);
        }
      }
      hydrated = true;
    } catch (err) {
      console.error('Hydrate seen receipts error:', err?.message || err);
    } finally {
      hydratingPromise = null;
    }
  })();

  await hydratingPromise;
}

export function getMessageSeenCount(messageId) {
  if (!messageId) return 0;
  return seenMap.get(messageId)?.size || 0;
}

export async function attachSeenCountsToMessages(messages = []) {
  await ensureSeenHydrated();
  return messages.map((msg) => ({
    ...msg,
    seen_count: getMessageSeenCount(msg.id),
  }));
}

export async function markMessagesSeenBatch({
  actor,
  messageIds = [],
  messages = [],
}) {
  await ensureSeenHydrated();
  const viewerKey = buildViewerKey(actor);
  if (!viewerKey || !Array.isArray(messageIds) || messageIds.length === 0) {
    return {};
  }

  const authorById = new Map();
  for (const m of messages) {
    if (m?.id) authorById.set(m.id, m);
  }

  const uniqueIds = Array.from(
    new Set(
      messageIds
        .filter((id) => typeof id === 'string' && id.length > 0)
        .slice(0, 120)
    )
  );

  const newlySeenIds = [];
  const updatedCounts = {};

  for (const msgId of uniqueIds) {
    const msg = authorById.get(msgId);
    // Count viewers other than the message author (or if author is unknown, still allow)
    if (
      msg &&
      actor.userType === 'staff' &&
      msg.sender_staff_id &&
      msg.sender_staff_id === actor.id
    ) {
      continue;
    }

    let set = seenMap.get(msgId);
    if (!set) {
      set = new Set();
      seenMap.set(msgId, set);
    }

    if (!set.has(viewerKey)) {
      set.add(viewerKey);
      newlySeenIds.push(msgId);
    }
    updatedCounts[msgId] = set.size;
  }

  if (newlySeenIds.length > 0 && !isUsingMockDatabase()) {
    try {
      await supabaseAdmin.from('audit_logs').insert({
        actor_staff_id: actor.userType === 'staff' ? actor.id : null,
        actor_login_id:
          actor.userType === 'staff'
            ? actor.staff?.login_id || actor.displayName || null
            : actor.student?.mur_id || actor.displayName || null,
        actor_role: actor.role || actor.userType || 'student',
        action: PORTAL_MSG_SEEN_ACTION,
        target_type: 'portal_messages',
        target_id: viewerKey,
        metadata: {
          viewerName: actor.displayName || null,
          messageIds: newlySeenIds,
        },
      });
    } catch (err) {
      console.error('Persist message seen receipts error:', err?.message || err);
    }
  }

  return updatedCounts;
}

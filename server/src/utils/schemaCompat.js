import crypto from 'node:crypto';
import { isUsingMockDatabase, supabaseAdmin } from '../config/supabase.js';

const PORTAL_MSG_ACTION = '__PORTAL_CHAT_MESSAGE__';
const PORTAL_NOTICE_ACTION = '__PORTAL_NOTICE__';

const mockOnlyMessages = [];
const mockOnlyNotices = [];
const fallbackNoticeMeta = new Map();
const selfTeacherCache = new Map();

export function isSchemaMismatchError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === '42P01' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the') ||
    msg.includes('schema cache')
  );
}

export function setSelfTeacherFallback(staffId, isTeacher) {
  selfTeacherCache.set(staffId, Boolean(isTeacher));
}

export function applySelfTeacherFallback(profile, authUser = null) {
  if (!profile) return profile;
  if (typeof profile.is_teacher === 'boolean') return profile;
  const metaVal = authUser?.user_metadata?.is_teacher;
  const cached = selfTeacherCache.get(profile.id);
  return {
    ...profile,
    is_teacher:
      cached !== undefined
        ? cached
        : metaVal !== undefined
          ? Boolean(metaVal)
          : profile.role === 'teacher',
  };
}

export async function fetchStaffProfileWithCompat({
  client = supabaseAdmin,
  column,
  value,
  authUser = null,
}) {
  const { data, error } = await client
    .from('staff_profiles')
    .select(
      'id, auth_user_id, login_id, auth_email, display_name, role, is_teacher, status, department_code, created_at'
    )
    .eq(column, value)
    .maybeSingle();

  if (!error) return { data, error: null };
  if (!isSchemaMismatchError(error)) return { data: null, error };

  const fallback = await client
    .from('staff_profiles')
    .select(
      'id, auth_user_id, login_id, auth_email, display_name, role, status, department_code, created_at'
    )
    .eq(column, value)
    .maybeSingle();

  if (fallback.error || !fallback.data) {
    return fallback;
  }

  let resolvedAuth = authUser;
  if (!resolvedAuth && fallback.data.auth_user_id && supabaseAdmin?.auth?.admin?.getUserById) {
    try {
      const res = await supabaseAdmin.auth.admin.getUserById(
        fallback.data.auth_user_id
      );
      resolvedAuth = res?.data?.user || null;
    } catch {
      resolvedAuth = null;
    }
  }

  return {
    data: applySelfTeacherFallback(fallback.data, resolvedAuth),
    error: null,
  };
}

export async function fetchStaffListWithCompat(queryBuilderFn) {
  const full = await queryBuilderFn(
    'id, login_id, display_name, role, is_teacher, status, department_code, created_at'
  );
  if (!full.error) return full;
  if (!isSchemaMismatchError(full.error)) return full;

  const basic = await queryBuilderFn(
    'id, login_id, display_name, role, status, department_code, created_at'
  );
  if (basic.error) return basic;
  return {
    data: (basic.data || []).map((row) => applySelfTeacherFallback(row)),
    error: null,
  };
}

const PORTAL_NOTICE_META_ACTION = '__PORTAL_NOTICE_META__';

function normDeptCode(val) {
  const s = String(val || '').trim().toUpperCase();
  return s || null;
}

function extractHodDeptFromCreatorName(name) {
  const match = String(name || '').match(/\(HOD\s+([A-Z0-9_-]+)\)/i);
  return match ? normDeptCode(match[1]) : null;
}

async function resolveNoticeMetaExtras(rows) {
  const result = new Map();
  if (!Array.isArray(rows) || rows.length === 0) return result;

  const needLookupIds = [];
  const needCreatorIds = new Set();

  for (const row of rows) {
    if (!row?.id) continue;
    const memMeta = fallbackNoticeMeta.get(row.id);
    if (memMeta) {
      result.set(row.id, memMeta);
      continue;
    }
    const rowDept = normDeptCode(row.department_code);
    if (rowDept) {
      result.set(row.id, {
        department_code: rowDept,
        is_emergency: Boolean(row.is_emergency),
        created_by_role: null,
      });
      continue;
    }
    const parsedFromName = extractHodDeptFromCreatorName(row.created_by_name);
    if (parsedFromName) {
      result.set(row.id, {
        department_code: parsedFromName,
        is_emergency: Boolean(row.is_emergency),
        created_by_role: 'hod',
      });
      continue;
    }
    needLookupIds.push(row.id);
    if (row.created_by) needCreatorIds.add(row.created_by);
  }

  if (needLookupIds.length > 0 && !isUsingMockDatabase()) {
    try {
      const { data: metaRows } = await supabaseAdmin
        .from('audit_logs')
        .select('target_id, actor_role, metadata')
        .eq('action', PORTAL_NOTICE_META_ACTION)
        .in('target_id', needLookupIds);

      for (const mr of metaRows || []) {
        const nid = mr.metadata?.notice_id || mr.target_id;
        if (!nid) continue;
        const resolved = {
          department_code: normDeptCode(mr.metadata?.department_code),
          is_emergency: Boolean(mr.metadata?.is_emergency),
          created_by_role: mr.metadata?.created_by_role || mr.actor_role || null,
        };
        result.set(nid, resolved);
        fallbackNoticeMeta.set(nid, resolved);
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // Safety check: if a notice still has no department_code, inspect creator staff_profiles
  // so an HOD/teacher notice never leaks campus-wide across departments.
  const unresolvedCreatorIds = new Set();
  for (const row of rows) {
    if (!row?.id || !row.created_by) continue;
    if (!result.has(row.id) && !normDeptCode(row.department_code)) {
      unresolvedCreatorIds.add(row.created_by);
    }
  }

  if (unresolvedCreatorIds.size > 0 && !isUsingMockDatabase()) {
    try {
      const { data: creators } = await supabaseAdmin
        .from('staff_profiles')
        .select('id, role, department_code')
        .in('id', Array.from(unresolvedCreatorIds));

      const creatorMap = new Map((creators || []).map((c) => [c.id, c]));
      for (const row of rows) {
        if (!row?.id || result.has(row.id) || !row.created_by) continue;
        const creator = creatorMap.get(row.created_by);
        if (creator && creator.role !== 'chief_admin') {
          const resolved = {
            department_code: normDeptCode(creator.department_code) || '__SCOPED__',
            is_emergency: Boolean(row.is_emergency),
            created_by_role: creator.role,
          };
          result.set(row.id, resolved);
          fallbackNoticeMeta.set(row.id, resolved);
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return result;
}

function enrichNoticeRow(row, extraMetaMap = null) {
  if (!row) return row;
  const meta = extraMetaMap?.get(row.id) || fallbackNoticeMeta.get(row.id);
  const resolvedDept =
    meta?.department_code !== undefined
      ? meta.department_code
      : normDeptCode(row.department_code) || extractHodDeptFromCreatorName(row.created_by_name);
  return {
    ...row,
    department_code: resolvedDept,
    is_emergency: meta ? Boolean(meta.is_emergency) : Boolean(row.is_emergency),
  };
}

function auditRowToNotice(row) {
  const m = row?.metadata || {};
  return {
    id: row.id,
    title: m.title || '',
    message: m.message || '',
    audience: m.audience || 'both',
    department_code: normDeptCode(m.department_code) || extractHodDeptFromCreatorName(m.created_by_name),
    is_emergency: Boolean(m.is_emergency),
    expires_at: m.expires_at,
    is_active: m.is_active !== false,
    created_by: row.actor_staff_id || m.created_by || null,
    created_by_name: m.created_by_name || 'Faculty',
    created_at: row.created_at,
  };
}

export async function fetchNoticesWithCompat({
  client = supabaseAdmin,
  audienceFilter = null,
  departmentCode = null,
  onlyActive = true,
  includeChiefAll = false,
}) {
  const nowIso = new Date().toISOString();
  const normDept = normDeptCode(departmentCode);

  let q = client
    .from('notices')
    .select(
      'id, title, message, audience, department_code, is_emergency, expires_at, is_active, created_by, created_by_name, created_at'
    )
    .order('created_at', { ascending: false });

  if (onlyActive) {
    q = q.eq('is_active', true).gt('expires_at', nowIso);
  }
  if (Array.isArray(audienceFilter)) {
    q = q.in('audience', audienceFilter);
  } else if (audienceFilter) {
    q = q.eq('audience', audienceFilter);
  }
  if (!includeChiefAll && normDept) {
    q = q.or(`department_code.is.null,department_code.eq.${normDept}`);
  }

  const res = await q;
  if (!res.error) {
    const rawRows = res.data || [];
    const extraMeta = await resolveNoticeMetaExtras(rawRows);
    const filtered = rawRows
      .map((row) => enrichNoticeRow(row, extraMeta))
      .filter((n) => {
        if (includeChiefAll || !normDept) return true;
        return !n.department_code || normDeptCode(n.department_code) === normDept;
      });
    return { data: filtered, error: null };
  }
  if (!isSchemaMismatchError(res.error)) return { data: [], error: res.error };

  // Fallback for 001 notices schema (columns department_code/is_emergency missing)
  let fq = client
    .from('notices')
    .select(
      'id, title, message, audience, expires_at, is_active, created_by, created_by_name, created_at'
    )
    .order('created_at', { ascending: false });

  if (onlyActive) {
    fq = fq.eq('is_active', true).gt('expires_at', nowIso);
  }
  if (Array.isArray(audienceFilter)) {
    fq = fq.in('audience', audienceFilter);
  } else if (audienceFilter) {
    fq = fq.eq('audience', audienceFilter);
  }

  const fallback = await fq;
  if (!fallback.error) {
    const rawRows = fallback.data || [];
    const extraMeta = await resolveNoticeMetaExtras(rawRows);
    const enriched = rawRows
      .map((row) => enrichNoticeRow(row, extraMeta))
      .filter((n) => {
        if (includeChiefAll || !normDept) return true;
        return !n.department_code || normDeptCode(n.department_code) === normDept;
      });
    return { data: enriched, error: null };
  }

  if (!isSchemaMismatchError(fallback.error)) {
    return { data: [], error: fallback.error };
  }

  // Fallback when notices table itself has not been migrated yet: persist in Supabase audit_logs
  if (!isUsingMockDatabase()) {
    const { data: rows, error: dbErr } = await supabaseAdmin
      .from('audit_logs')
      .select('id, actor_staff_id, metadata, created_at')
      .eq('action', PORTAL_NOTICE_ACTION)
      .order('created_at', { ascending: false })
      .limit(80);

    if (!dbErr) {
      const nowMs = Date.now();
      const parsed = (rows || []).map(auditRowToNotice).filter((n) => {
        if (onlyActive && (!n.is_active || new Date(n.expires_at).getTime() <= nowMs)) {
          return false;
        }
        if (Array.isArray(audienceFilter) && !audienceFilter.includes(n.audience)) {
          return false;
        }
        if (typeof audienceFilter === 'string' && n.audience !== audienceFilter) {
          return false;
        }
        if (!includeChiefAll && normDept) {
          return !n.department_code || normDeptCode(n.department_code) === normDept;
        }
        return true;
      });
      return { data: parsed, error: null };
    }
  }

  const nowMs = Date.now();
  const mem = mockOnlyNotices.filter((n) => {
    if (onlyActive && (!n.is_active || new Date(n.expires_at).getTime() <= nowMs)) {
      return false;
    }
    if (Array.isArray(audienceFilter) && !audienceFilter.includes(n.audience)) {
      return false;
    }
    if (typeof audienceFilter === 'string' && n.audience !== audienceFilter) {
      return false;
    }
    if (!includeChiefAll && normDept) {
      return !n.department_code || normDeptCode(n.department_code) === normDept;
    }
    return true;
  });
  return { data: mem, error: null };
}

export async function insertNoticeWithCompat({
  client = supabaseAdmin,
  payload,
  createdByRole = null,
}) {
  const normalizedDept = normDeptCode(payload.department_code);
  const cleanPayload = {
    title: payload.title,
    message: payload.message,
    audience: payload.audience,
    department_code: normalizedDept,
    is_emergency: Boolean(payload.is_emergency),
    expires_at: payload.expires_at,
    is_active: payload.is_active ?? true,
    created_by: payload.created_by,
    created_by_name: payload.created_by_name,
  };

  const res = await client
    .from('notices')
    .insert(cleanPayload)
    .select(
      'id, title, message, audience, department_code, is_emergency, expires_at, is_active, created_by, created_by_name, created_at'
    )
    .single();

  if (!res.error) return res;
  if (!isSchemaMismatchError(res.error)) return res;

  const legacyPayload = {
    title: cleanPayload.title,
    message: cleanPayload.message,
    audience: cleanPayload.audience,
    expires_at: cleanPayload.expires_at,
    is_active: cleanPayload.is_active,
    created_by: cleanPayload.created_by,
    created_by_name: cleanPayload.created_by_name,
  };

  const fallback = await client
    .from('notices')
    .insert(legacyPayload)
    .select(
      'id, title, message, audience, expires_at, is_active, created_by, created_by_name, created_at'
    )
    .single();

  if (!fallback.error && fallback.data) {
    const metaObj = {
      notice_id: fallback.data.id,
      department_code: normalizedDept,
      is_emergency: cleanPayload.is_emergency,
      created_by_role: createdByRole || null,
    };
    fallbackNoticeMeta.set(fallback.data.id, metaObj);

    if (!isUsingMockDatabase()) {
      await supabaseAdmin
        .from('audit_logs')
        .insert({
          actor_staff_id: cleanPayload.created_by || null,
          actor_role: createdByRole || null,
          action: PORTAL_NOTICE_META_ACTION,
          target_type: 'notices',
          target_id: String(fallback.data.id),
          metadata: metaObj,
        })
        .catch(() => {});
    }

    return {
      data: {
        ...fallback.data,
        department_code: normalizedDept,
        is_emergency: cleanPayload.is_emergency,
      },
      error: null,
    };
  }

  if (fallback.error && !isSchemaMismatchError(fallback.error)) {
    return fallback;
  }

  // Persist into Supabase audit_logs when notices table is absent
  if (!isUsingMockDatabase()) {
    const { data: inserted, error: dbErr } = await supabaseAdmin
      .from('audit_logs')
      .insert({
        actor_staff_id: cleanPayload.created_by || null,
        actor_role: createdByRole || null,
        action: PORTAL_NOTICE_ACTION,
        target_type: 'notices',
        target_id: normalizedDept || 'ALL',
        metadata: cleanPayload,
      })
      .select('id, actor_staff_id, metadata, created_at')
      .single();

    if (!dbErr && inserted) {
      return { data: auditRowToNotice(inserted), error: null };
    }
  }

  const created = {
    id: crypto.randomUUID(),
    ...cleanPayload,
    created_at: new Date().toISOString(),
  };
  mockOnlyNotices.unshift(created);
  return { data: created, error: null };
}

export async function deleteNoticeWithCompat({
  client = supabaseAdmin,
  noticeId,
  departmentCode = null,
  actorStaffId = null,
}) {
  const normDept = normDeptCode(departmentCode);

  let q = client.from('notices').delete().eq('id', noticeId);
  if (normDept) {
    q = q.eq('department_code', normDept);
  }
  const res = await q.select('id, department_code').maybeSingle();

  if (!res.error) {
    fallbackNoticeMeta.delete(noticeId);
    if (!isUsingMockDatabase()) {
      supabaseAdmin
        .from('audit_logs')
        .delete()
        .eq('action', PORTAL_NOTICE_META_ACTION)
        .eq('target_id', String(noticeId))
        .catch(() => {});
    }
    return res;
  }
  if (!isSchemaMismatchError(res.error)) return res;

  // Fallback when department_code column doesn't exist yet
  if (normDept) {
    const { data: existingRow } = await client
      .from('notices')
      .select('id, created_by, created_by_name')
      .eq('id', noticeId)
      .maybeSingle();

    if (!existingRow) return { data: null, error: null };
    const metaMap = await resolveNoticeMetaExtras([existingRow]);
    const resolved = metaMap.get(existingRow.id);
    const resolvedDept = normDeptCode(resolved?.department_code);

    if (resolvedDept && resolvedDept !== normDept) {
      return { data: null, error: null };
    }
    if (!resolvedDept && actorStaffId && existingRow.created_by !== actorStaffId) {
      return { data: null, error: null };
    }
  }

  const fallback = await client
    .from('notices')
    .delete()
    .eq('id', noticeId)
    .select('id')
    .maybeSingle();

  if (!fallback.error) {
    if (fallback.data) {
      const meta = fallbackNoticeMeta.get(noticeId);
      fallbackNoticeMeta.delete(noticeId);
      if (!isUsingMockDatabase()) {
        supabaseAdmin
          .from('audit_logs')
          .delete()
          .eq('action', PORTAL_NOTICE_META_ACTION)
          .eq('target_id', String(noticeId))
          .catch(() => {});
      }
      return {
        data: {
          id: fallback.data.id,
          department_code: meta?.department_code || normDept || null,
        },
        error: null,
      };
    }
    return fallback;
  }

  if (!isSchemaMismatchError(fallback.error)) {
    return fallback;
  }

  if (!isUsingMockDatabase()) {
    const { data: existing } = await supabaseAdmin
      .from('audit_logs')
      .select('id, actor_staff_id, metadata')
      .eq('id', noticeId)
      .eq('action', PORTAL_NOTICE_ACTION)
      .maybeSingle();

    if (!existing) return { data: null, error: null };
    const existingDept = normDeptCode(existing.metadata?.department_code);
    if (normDept && existingDept !== normDept) {
      return { data: null, error: null };
    }
    if (
      normDept &&
      actorStaffId &&
      existing.actor_staff_id &&
      existing.actor_staff_id !== actorStaffId &&
      existingDept !== normDept
    ) {
      return { data: null, error: null };
    }

    const { error: delErr } = await supabaseAdmin
      .from('audit_logs')
      .delete()
      .eq('id', noticeId)
      .eq('action', PORTAL_NOTICE_ACTION);

    if (delErr) return { data: null, error: delErr };
    return {
      data: { id: noticeId, department_code: existingDept },
      error: null,
    };
  }

  const idx = mockOnlyNotices.findIndex((n) => n.id === noticeId);
  if (idx === -1) return { data: null, error: null };
  const [removed] = mockOnlyNotices.splice(idx, 1);
  return {
    data: { id: removed.id, department_code: removed.department_code || null },
    error: null,
  };
}

function auditRowToMessage(row) {
  const m = row?.metadata || {};
  return {
    id: row.id,
    department_code: m.department_code ?? null,
    sender_staff_id: m.sender_staff_id || row.actor_staff_id || null,
    sender_name: m.sender_name || 'Faculty',
    sender_role: m.sender_role || row.actor_role || 'teacher',
    message_type: m.message_type || 'text',
    body: m.body ?? null,
    link_url: m.link_url ?? null,
    attachment_url: m.attachment_url ?? null,
    attachment_name: m.attachment_name ?? null,
    attachment_kind: m.attachment_kind ?? null,
    created_at: row.created_at,
  };
}

export async function fetchPortalMessagesWithCompat({
  departmentCode = null,
  includeChiefAll = false,
}) {
  let q = supabaseAdmin
    .from('portal_messages')
    .select(
      'id, department_code, sender_staff_id, sender_name, sender_role, message_type, body, link_url, attachment_url, attachment_name, attachment_kind, created_at'
    )
    .order('created_at', { ascending: true })
    .limit(120);

  if (!includeChiefAll && departmentCode) {
    q = q.or(`department_code.is.null,department_code.eq.${departmentCode}`);
  }

  const res = await q;
  if (!res.error) return { data: res.data || [], error: null };
  if (!isSchemaMismatchError(res.error)) return { data: [], error: res.error };

  // Durable PostgreSQL fallback via audit_logs when portal_messages table is absent
  if (!isUsingMockDatabase()) {
    const { data: rows, error: dbErr } = await supabaseAdmin
      .from('audit_logs')
      .select('id, actor_staff_id, actor_role, metadata, created_at')
      .eq('action', PORTAL_MSG_ACTION)
      .order('created_at', { ascending: true })
      .limit(200);

    if (dbErr) return { data: [], error: dbErr };

    const scoped = (rows || [])
      .map(auditRowToMessage)
      .filter(
        (m) =>
          includeChiefAll ||
          !m.department_code ||
          m.department_code === departmentCode
      );
    return { data: scoped.slice(-120), error: null };
  }

  const scoped = mockOnlyMessages.filter(
    (m) =>
      includeChiefAll ||
      !m.department_code ||
      m.department_code === departmentCode
  );
  return { data: scoped.slice(-120), error: null };
}

export async function insertPortalMessageWithCompat(payload) {
  const res = await supabaseAdmin
    .from('portal_messages')
    .insert(payload)
    .select(
      'id, department_code, sender_staff_id, sender_name, sender_role, message_type, body, link_url, attachment_url, attachment_name, attachment_kind, created_at'
    )
    .single();

  if (!res.error) return res;
  if (!isSchemaMismatchError(res.error)) return res;

  // Durable PostgreSQL fallback via audit_logs when portal_messages table is absent
  if (!isUsingMockDatabase()) {
    const { data: inserted, error: dbErr } = await supabaseAdmin
      .from('audit_logs')
      .insert({
        actor_staff_id: payload.sender_staff_id || null,
        actor_role: payload.sender_role || 'teacher',
        action: PORTAL_MSG_ACTION,
        target_type: 'portal_messages',
        target_id: payload.department_code || 'ALL',
        metadata: payload,
      })
      .select('id, actor_staff_id, actor_role, metadata, created_at')
      .single();

    if (dbErr) return { data: null, error: dbErr };
    return { data: auditRowToMessage(inserted), error: null };
  }

  const created = {
    id: crypto.randomUUID(),
    ...payload,
    created_at: new Date().toISOString(),
  };
  mockOnlyMessages.push(created);
  if (mockOnlyMessages.length > 300) {
    mockOnlyMessages.splice(0, mockOnlyMessages.length - 300);
  }
  return { data: created, error: null };
}

export async function findPortalMessageByIdWithCompat(id) {
  const res = await supabaseAdmin
    .from('portal_messages')
    .select('id, sender_staff_id, department_code')
    .eq('id', id)
    .maybeSingle();

  if (!res.error) return res;
  if (!isSchemaMismatchError(res.error)) return res;

  if (!isUsingMockDatabase()) {
    const { data: row, error: dbErr } = await supabaseAdmin
      .from('audit_logs')
      .select('id, actor_staff_id, metadata')
      .eq('id', id)
      .eq('action', PORTAL_MSG_ACTION)
      .maybeSingle();

    if (dbErr) return { data: null, error: dbErr };
    if (!row) return { data: null, error: null };
    return {
      data: {
        id: row.id,
        sender_staff_id: row.metadata?.sender_staff_id || row.actor_staff_id,
        department_code: row.metadata?.department_code ?? null,
      },
      error: null,
    };
  }

  const found = mockOnlyMessages.find((m) => m.id === id) || null;
  return { data: found, error: null };
}

export async function deletePortalMessageWithCompat(id) {
  const res = await supabaseAdmin.from('portal_messages').delete().eq('id', id);
  if (!res.error) return res;
  if (!isSchemaMismatchError(res.error)) return res;

  if (!isUsingMockDatabase()) {
    const { error: dbErr } = await supabaseAdmin
      .from('audit_logs')
      .delete()
      .eq('id', id)
      .eq('action', PORTAL_MSG_ACTION);
    return { error: dbErr || null };
  }

  const idx = mockOnlyMessages.findIndex((m) => m.id === id);
  if (idx !== -1) mockOnlyMessages.splice(idx, 1);
  return { error: null };
}

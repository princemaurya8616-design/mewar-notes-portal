import crypto from 'node:crypto';
import { supabaseAdmin } from '../config/supabase.js';

const fallbackMessages = [];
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

function enrichNoticeRow(row) {
  if (!row) return row;
  const meta = fallbackNoticeMeta.get(row.id);
  return {
    department_code: meta ? meta.department_code : row.department_code ?? null,
    is_emergency: meta ? meta.is_emergency : Boolean(row.is_emergency),
    ...row,
    ...(meta
      ? {
          department_code: meta.department_code,
          is_emergency: meta.is_emergency,
        }
      : {}),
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
  if (!includeChiefAll && departmentCode) {
    q = q.or(`department_code.is.null,department_code.eq.${departmentCode}`);
  }

  const res = await q;
  if (!res.error) return { data: res.data || [], error: null };
  if (!isSchemaMismatchError(res.error)) return { data: [], error: res.error };

  // Fallback for 001 schema (before 002 columns department_code/is_emergency exist)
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
  if (fallback.error) return { data: [], error: fallback.error };

  const enriched = (fallback.data || []).map(enrichNoticeRow).filter((n) => {
    if (includeChiefAll || !departmentCode) return true;
    return !n.department_code || n.department_code === departmentCode;
  });

  return { data: enriched, error: null };
}

export async function insertNoticeWithCompat({
  client = supabaseAdmin,
  payload,
}) {
  const res = await client
    .from('notices')
    .insert(payload)
    .select(
      'id, title, message, audience, department_code, is_emergency, expires_at, is_active, created_by, created_by_name, created_at'
    )
    .single();

  if (!res.error) return res;
  if (!isSchemaMismatchError(res.error)) return res;

  // Fallback for 001 notices schema
  const legacyPayload = {
    title: payload.title,
    message: payload.message,
    audience: payload.audience,
    expires_at: payload.expires_at,
    is_active: payload.is_active ?? true,
    created_by: payload.created_by,
    created_by_name: payload.created_by_name,
  };

  const fallback = await client
    .from('notices')
    .insert(legacyPayload)
    .select(
      'id, title, message, audience, expires_at, is_active, created_by, created_by_name, created_at'
    )
    .single();

  if (fallback.error || !fallback.data) return fallback;

  fallbackNoticeMeta.set(fallback.data.id, {
    department_code: payload.department_code || null,
    is_emergency: Boolean(payload.is_emergency),
  });

  return {
    data: {
      ...fallback.data,
      department_code: payload.department_code || null,
      is_emergency: Boolean(payload.is_emergency),
    },
    error: null,
  };
}

export async function deleteNoticeWithCompat({
  client = supabaseAdmin,
  noticeId,
  departmentCode = null,
  actorStaffId = null,
}) {
  let q = client.from('notices').delete().eq('id', noticeId);
  if (departmentCode) {
    q = q.eq('department_code', departmentCode);
  }
  const res = await q.select('id, department_code').maybeSingle();

  if (!res.error) {
    fallbackNoticeMeta.delete(noticeId);
    return res;
  }
  if (!isSchemaMismatchError(res.error)) return res;

  // Fallback when department_code column doesn't exist yet
  if (departmentCode) {
    const meta = fallbackNoticeMeta.get(noticeId);
    if (meta) {
      if (meta.department_code !== departmentCode) {
        return { data: null, error: null };
      }
    } else {
      const { data: existing, error: fetchErr } = await client
        .from('notices')
        .select('id, created_by, created_by_name')
        .eq('id', noticeId)
        .maybeSingle();

      if (fetchErr) return { data: null, error: fetchErr };
      if (!existing) return { data: null, error: null };

      const ownedByDeptHod =
        (actorStaffId && existing.created_by === actorStaffId) ||
        String(existing.created_by_name || '').includes(`(HOD ${departmentCode})`);

      if (!ownedByDeptHod) {
        return { data: null, error: null };
      }
    }
  }

  const fallback = await client
    .from('notices')
    .delete()
    .eq('id', noticeId)
    .select('id')
    .maybeSingle();

  if (fallback.data) {
    const meta = fallbackNoticeMeta.get(noticeId);
    fallbackNoticeMeta.delete(noticeId);
    return {
      data: {
        id: fallback.data.id,
        department_code: meta?.department_code || departmentCode || null,
      },
      error: null,
    };
  }
  return fallback;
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

  const scoped = fallbackMessages.filter(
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

  const created = {
    id: crypto.randomUUID(),
    ...payload,
    created_at: new Date().toISOString(),
  };
  fallbackMessages.push(created);
  if (fallbackMessages.length > 300) {
    fallbackMessages.splice(0, fallbackMessages.length - 300);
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

  const found = fallbackMessages.find((m) => m.id === id) || null;
  return { data: found, error: null };
}

export async function deletePortalMessageWithCompat(id) {
  const res = await supabaseAdmin.from('portal_messages').delete().eq('id', id);
  if (!res.error) return res;
  if (!isSchemaMismatchError(res.error)) return res;

  const idx = fallbackMessages.findIndex((m) => m.id === id);
  if (idx !== -1) fallbackMessages.splice(idx, 1);
  return { error: null };
}

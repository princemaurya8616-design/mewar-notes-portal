import { supabaseAdmin } from '../config/supabase.js';

export async function recordAuditLog({
  actorStaffId = null,
  actorLoginId = null,
  actorRole = null,
  action,
  targetType = null,
  targetId = null,
  metadata = {},
}) {
  try {
    await supabaseAdmin.from('audit_logs').insert({
      actor_staff_id: actorStaffId,
      actor_login_id: actorLoginId,
      actor_role: actorRole,
      action,
      target_type: targetType,
      target_id: targetId,
      metadata,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err?.message || err);
  }
}

import { validateEnv } from '../config/env.js';
import { loginIdToInternalEmail, supabaseAdmin } from '../config/supabase.js';
import { recordAuditLog } from '../utils/audit.js';

/**
 * One-time, idempotent server-side bootstrap for the single initial Chief Admin account.
 *
 * Security guarantees:
 * - Runs strictly server-side via CLI (`npm run bootstrap:chief-admin`).
 * - Never exposes the password in frontend JS, public DB queries, API responses, or logs.
 * - Uses Supabase Auth password hashing (`auth.admin.createUser`).
 * - Locks itself via `system_bootstrap_state.bootstrap_locked = true` after initialization.
 * - Enforced at the PostgreSQL level by `uniq_single_chief_admin` and `guard_chief_admin_integrity`.
 */
export async function runChiefAdminBootstrap() {
  validateEnv();

  const loginId = String(
    process.env.CHIEF_ADMIN_LOGIN_ID || 'ASHOKKUMARGADIYA301126'
  )
    .trim()
    .toUpperCase();
  const initialPassword =
    process.env.CHIEF_ADMIN_PASSWORD || 'ASHOKKUMARGADIYA301126';
  const displayName = String(
    process.env.CHIEF_ADMIN_DISPLAY_NAME || 'Ashok Kumar Gadiya'
  ).trim();
  const authEmail = loginIdToInternalEmail(loginId);

  // 1. Check one-time bootstrap lock state
  const { data: lockState, error: lockErr } = await supabaseAdmin
    .from('system_bootstrap_state')
    .select('id, chief_admin_initialized, bootstrap_locked, initialized_at')
    .eq('id', 1)
    .maybeSingle();

  if (lockErr) {
    throw new Error(
      `Failed to read system_bootstrap_state (ensure migration 001_schema_and_rls.sql was applied): ${lockErr.message}`
    );
  }

  if (lockState?.bootstrap_locked || lockState?.chief_admin_initialized) {
    console.log(
      `[Bootstrap] Chief Admin already initialized and bootstrap is locked (${lockState.initialized_at || 'locked'}). Exiting cleanly.`
    );
    return { status: 'already_initialized' };
  }

  // 2. Check if any chief_admin already exists in staff_profiles
  const { data: existingChief, error: chiefLookupErr } = await supabaseAdmin
    .from('staff_profiles')
    .select('id, login_id')
    .eq('role', 'chief_admin')
    .maybeSingle();

  if (chiefLookupErr) {
    throw new Error(`Failed checking existing Chief Admin: ${chiefLookupErr.message}`);
  }

  if (existingChief) {
    // Lock bootstrap state if profile already exists
    await supabaseAdmin
      .from('system_bootstrap_state')
      .update({
        chief_admin_initialized: true,
        bootstrap_locked: true,
        initialized_at: new Date().toISOString(),
        initialized_login_id: existingChief.login_id,
      })
      .eq('id', 1);

    console.log(
      `[Bootstrap] Existing Chief Admin (${existingChief.login_id}) detected. Bootstrap locked.`
    );
    return { status: 'already_initialized' };
  }

  // 3. Provision user in Supabase Auth (password hashed by Supabase Auth)
  const { data: createdAuth, error: createAuthErr } =
    await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password: initialPassword,
      email_confirm: true,
      user_metadata: {
        login_id: loginId,
        display_name: displayName,
        role: 'chief_admin',
      },
    });

  if (createAuthErr || !createdAuth?.user) {
    throw new Error(
      `Failed creating Chief Admin in Supabase Auth: ${createAuthErr?.message || 'Unknown error'}`
    );
  }

  const authUserId = createdAuth.user.id;

  // 4. Insert Chief Admin profile into public.staff_profiles
  const { data: profile, error: profileInsertErr } = await supabaseAdmin
    .from('staff_profiles')
    .insert({
      auth_user_id: authUserId,
      login_id: loginId,
      auth_email: authEmail,
      display_name: displayName,
      role: 'chief_admin',
      status: 'active',
      department_code: null,
    })
    .select('id, login_id, display_name, role, status')
    .single();

  if (profileInsertErr) {
    // Roll back Supabase Auth user if profile insert failed
    await supabaseAdmin.auth.admin.deleteUser(authUserId);
    throw new Error(
      `Failed inserting Chief Admin profile: ${profileInsertErr.message}`
    );
  }

  // 5. Permanently lock bootstrap after successful initialization
  const { error: lockUpdateErr } = await supabaseAdmin
    .from('system_bootstrap_state')
    .update({
      chief_admin_initialized: true,
      bootstrap_locked: true,
      initialized_at: new Date().toISOString(),
      initialized_login_id: loginId,
    })
    .eq('id', 1);

  if (lockUpdateErr) {
    throw new Error(`Failed locking bootstrap state: ${lockUpdateErr.message}`);
  }

  await recordAuditLog({
    actorStaffId: profile.id,
    actorLoginId: profile.login_id,
    actorRole: 'chief_admin',
    action: 'CHIEF_ADMIN_BOOTSTRAPPED',
    targetType: 'staff_profiles',
    targetId: profile.id,
    metadata: { displayName: profile.display_name },
  });

  console.log(
    `[Bootstrap] Chief Admin initialized (${profile.login_id} — ${profile.display_name}). Bootstrap is now locked.`
  );
  return { status: 'initialized', loginId: profile.login_id };
}

// Execute when invoked directly via CLI
const isDirectRun =
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('bootstrapChiefAdmin.js');

if (isDirectRun) {
  runChiefAdminBootstrap()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Bootstrap Error]', err?.message || err);
      process.exit(1);
    });
}

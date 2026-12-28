-- ============================================================================
-- Mewar University Notes Portal — Supabase Schema, Constraints & RLS Policies
-- ============================================================================
-- Run this migration first in Supabase SQL Editor or via Supabase CLI.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Departments
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Students Directory (populated from university enrollment records)
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  s_no INTEGER,
  mur_id TEXT UNIQUE NOT NULL,
  roll_no TEXT,
  full_name TEXT NOT NULL,
  course_branch_sem_year TEXT,
  department_code TEXT REFERENCES public.departments(code) ON UPDATE CASCADE,
  room_no TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_students_mur_id ON public.students (mur_id);
CREATE INDEX IF NOT EXISTS idx_students_dept_code ON public.students (department_code);

-- 3. Staff Profiles (linked 1:1 with Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  login_id TEXT UNIQUE NOT NULL,
  auth_email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('chief_admin', 'hod', 'teacher')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'inactive')),
  department_code TEXT REFERENCES public.departments(code) ON UPDATE CASCADE,
  created_by UUID REFERENCES public.staff_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_staff_department_required CHECK (
    role = 'chief_admin' OR department_code IS NOT NULL
  ),
  CONSTRAINT chk_login_id_uppercase CHECK (login_id = UPPER(TRIM(login_id)))
);

-- Guarantee at most ONE Chief Admin in the entire database
CREATE UNIQUE INDEX IF NOT EXISTS uniq_single_chief_admin
  ON public.staff_profiles (role)
  WHERE role = 'chief_admin';

CREATE INDEX IF NOT EXISTS idx_staff_login_id ON public.staff_profiles (login_id);
CREATE INDEX IF NOT EXISTS idx_staff_role_dept ON public.staff_profiles (role, department_code);

-- 4. One-Time Bootstrap Lock Table
CREATE TABLE IF NOT EXISTS public.system_bootstrap_state (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  chief_admin_initialized BOOLEAN NOT NULL DEFAULT FALSE,
  bootstrap_locked BOOLEAN NOT NULL DEFAULT FALSE,
  initialized_at TIMESTAMPTZ,
  initialized_login_id TEXT
);

INSERT INTO public.system_bootstrap_state (id, chief_admin_initialized, bootstrap_locked)
VALUES (1, FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;

-- 5. Academic Notes
CREATE TABLE IF NOT EXISTS public.academic_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  unit_label TEXT,
  course_filter TEXT NOT NULL,
  semester TEXT,
  department_code TEXT NOT NULL REFERENCES public.departments(code) ON UPDATE CASCADE,
  summary TEXT,
  content_markdown TEXT,
  resource_url TEXT,
  uploaded_by UUID REFERENCES public.staff_profiles(id) ON DELETE SET NULL,
  uploaded_by_name TEXT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notes_dept ON public.academic_notes (department_code);
CREATE INDEX IF NOT EXISTS idx_notes_course ON public.academic_notes (course_filter);

-- 6. Security Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_staff_id UUID REFERENCES public.staff_profiles(id) ON DELETE SET NULL,
  actor_login_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Trigger: Prevent privilege escalation or duplicate Chief Admin mutation
CREATE OR REPLACE FUNCTION public.guard_chief_admin_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_locked BOOLEAN;
  v_existing_count INTEGER;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.role = 'chief_admin' THEN
    SELECT bootstrap_locked INTO v_locked FROM public.system_bootstrap_state WHERE id = 1;
    SELECT COUNT(*) INTO v_existing_count FROM public.staff_profiles WHERE role = 'chief_admin';
    IF COALESCE(v_locked, FALSE) = TRUE OR v_existing_count >= 1 THEN
      RAISE EXCEPTION 'Chief Admin already initialized. Duplicate Chief Admin creation is forbidden.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.role <> 'chief_admin' AND NEW.role = 'chief_admin' THEN
      RAISE EXCEPTION 'Role escalation to chief_admin is forbidden.';
    END IF;
    IF OLD.role = 'chief_admin' AND NEW.role <> 'chief_admin' THEN
      RAISE EXCEPTION 'Chief Admin role cannot be downgraded.';
    END IF;
    IF OLD.role = 'chief_admin' AND NEW.status <> 'active' THEN
      RAISE EXCEPTION 'Chief Admin account cannot be deactivated.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' AND OLD.role = 'chief_admin' THEN
    RAISE EXCEPTION 'Chief Admin account cannot be deleted.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_chief_admin_integrity ON public.staff_profiles;
CREATE TRIGGER trg_guard_chief_admin_integrity
  BEFORE INSERT OR UPDATE OR DELETE ON public.staff_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_chief_admin_integrity();

-- Updated_at trigger helper
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_staff_updated_at ON public.staff_profiles;
CREATE TRIGGER trg_staff_updated_at
  BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_notes_updated_at ON public.academic_notes;
CREATE TRIGGER trg_notes_updated_at
  BEFORE UPDATE ON public.academic_notes
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 8. Helper Functions for RLS (SECURITY DEFINER avoids infinite recursion)
CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.staff_profiles
  WHERE auth_user_id = auth.uid()
    AND status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_staff_department()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT department_code
  FROM public.staff_profiles
  WHERE auth_user_id = auth.uid()
    AND status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_profiles
    WHERE auth_user_id = auth.uid()
      AND status = 'active'
  );
$$;

-- ============================================================================
-- 9. Row-Level Security (RLS) Policies
-- ============================================================================

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_bootstrap_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- system_bootstrap_state: NO policies for anon/authenticated (service_role only)

-- departments: readable by active staff; manageable only by chief_admin
DROP POLICY IF EXISTS "Staff can read departments" ON public.departments;
CREATE POLICY "Staff can read departments"
  ON public.departments FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS "Chief Admin can manage departments" ON public.departments;
CREATE POLICY "Chief Admin can manage departments"
  ON public.departments FOR ALL
  TO authenticated
  USING (public.current_staff_role() = 'chief_admin')
  WITH CHECK (public.current_staff_role() = 'chief_admin');

-- students: NO anonymous read; active staff can read (HOD/Teacher scoped to department, Chief Admin all)
DROP POLICY IF EXISTS "Chief Admin can manage students" ON public.students;
CREATE POLICY "Chief Admin can manage students"
  ON public.students FOR ALL
  TO authenticated
  USING (public.current_staff_role() = 'chief_admin')
  WITH CHECK (public.current_staff_role() = 'chief_admin');

DROP POLICY IF EXISTS "HOD and Teacher can read department students" ON public.students;
CREATE POLICY "HOD and Teacher can read department students"
  ON public.students FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() IN ('hod', 'teacher')
    AND department_code = public.current_staff_department()
  );

-- staff_profiles: strict role hierarchy
DROP POLICY IF EXISTS "Staff can read own profile" ON public.staff_profiles;
CREATE POLICY "Staff can read own profile"
  ON public.staff_profiles FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Chief Admin can read all staff" ON public.staff_profiles;
CREATE POLICY "Chief Admin can read all staff"
  ON public.staff_profiles FOR SELECT
  TO authenticated
  USING (public.current_staff_role() = 'chief_admin');

DROP POLICY IF EXISTS "Chief Admin can create HOD and Teacher" ON public.staff_profiles;
CREATE POLICY "Chief Admin can create HOD and Teacher"
  ON public.staff_profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_staff_role() = 'chief_admin'
    AND role IN ('hod', 'teacher')
  );

DROP POLICY IF EXISTS "Chief Admin can update non-chief staff" ON public.staff_profiles;
CREATE POLICY "Chief Admin can update non-chief staff"
  ON public.staff_profiles FOR UPDATE
  TO authenticated
  USING (
    public.current_staff_role() = 'chief_admin'
    AND role IN ('hod', 'teacher')
  )
  WITH CHECK (
    public.current_staff_role() = 'chief_admin'
    AND role IN ('hod', 'teacher')
  );

DROP POLICY IF EXISTS "HOD can read department teachers" ON public.staff_profiles;
CREATE POLICY "HOD can read department teachers"
  ON public.staff_profiles FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() = 'hod'
    AND role = 'teacher'
    AND department_code = public.current_staff_department()
  );

DROP POLICY IF EXISTS "HOD can create teacher in own department" ON public.staff_profiles;
CREATE POLICY "HOD can create teacher in own department"
  ON public.staff_profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_staff_role() = 'hod'
    AND role = 'teacher'
    AND department_code = public.current_staff_department()
  );

DROP POLICY IF EXISTS "HOD can update teacher in own department" ON public.staff_profiles;
CREATE POLICY "HOD can update teacher in own department"
  ON public.staff_profiles FOR UPDATE
  TO authenticated
  USING (
    public.current_staff_role() = 'hod'
    AND role = 'teacher'
    AND department_code = public.current_staff_department()
  )
  WITH CHECK (
    public.current_staff_role() = 'hod'
    AND role = 'teacher'
    AND department_code = public.current_staff_department()
  );

-- academic_notes: staff read/manage within department (Chief Admin across all)
DROP POLICY IF EXISTS "Chief Admin can manage all notes" ON public.academic_notes;
CREATE POLICY "Chief Admin can manage all notes"
  ON public.academic_notes FOR ALL
  TO authenticated
  USING (public.current_staff_role() = 'chief_admin')
  WITH CHECK (public.current_staff_role() = 'chief_admin');

DROP POLICY IF EXISTS "HOD and Teacher can read department notes" ON public.academic_notes;
CREATE POLICY "HOD and Teacher can read department notes"
  ON public.academic_notes FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() IN ('hod', 'teacher')
    AND department_code = public.current_staff_department()
  );

DROP POLICY IF EXISTS "HOD and Teacher can insert department notes" ON public.academic_notes;
CREATE POLICY "HOD and Teacher can insert department notes"
  ON public.academic_notes FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_staff_role() IN ('hod', 'teacher')
    AND department_code = public.current_staff_department()
  );

DROP POLICY IF EXISTS "HOD and Teacher can update department notes" ON public.academic_notes;
CREATE POLICY "HOD and Teacher can update department notes"
  ON public.academic_notes FOR UPDATE
  TO authenticated
  USING (
    public.current_staff_role() IN ('hod', 'teacher')
    AND department_code = public.current_staff_department()
  )
  WITH CHECK (
    public.current_staff_role() IN ('hod', 'teacher')
    AND department_code = public.current_staff_department()
  );

DROP POLICY IF EXISTS "HOD can delete department notes" ON public.academic_notes;
CREATE POLICY "HOD can delete department notes"
  ON public.academic_notes FOR DELETE
  TO authenticated
  USING (
    public.current_staff_role() = 'hod'
    AND department_code = public.current_staff_department()
  );

DROP POLICY IF EXISTS "Teacher can delete own department notes" ON public.academic_notes;
CREATE POLICY "Teacher can delete own department notes"
  ON public.academic_notes FOR DELETE
  TO authenticated
  USING (
    public.current_staff_role() = 'teacher'
    AND department_code = public.current_staff_department()
    AND uploaded_by IN (
      SELECT id FROM public.staff_profiles WHERE auth_user_id = auth.uid()
    )
  );

-- audit_logs: readable only by Chief Admin
DROP POLICY IF EXISTS "Chief Admin can read audit logs" ON public.audit_logs;
CREATE POLICY "Chief Admin can read audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.current_staff_role() = 'chief_admin');

-- ============================================================================
-- 10. Schema & Role Grants
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT SELECT ON public.departments TO anon;

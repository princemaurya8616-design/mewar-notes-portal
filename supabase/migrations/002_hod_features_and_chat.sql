-- ============================================================================
-- Migration 002: HOD Self-Teaching, Department/Emergency Notices & Live Chat
-- ============================================================================

-- 1. Allow HOD to assign themselves as active teaching faculty without losing HOD role
ALTER TABLE public.staff_profiles
  ADD COLUMN IF NOT EXISTS is_teacher BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Ensure notices table exists with department scoping & emergency flag
CREATE TABLE IF NOT EXISTS public.notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'both' CHECK (audience IN ('both', 'teachers_only')),
  department_code TEXT REFERENCES public.departments(code) ON UPDATE CASCADE ON DELETE CASCADE,
  is_emergency BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.staff_profiles(id) ON DELETE SET NULL,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.notices
  ADD COLUMN IF NOT EXISTS department_code TEXT REFERENCES public.departments(code) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE public.notices
  ADD COLUMN IF NOT EXISTS is_emergency BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_notices_active_exp ON public.notices (is_active, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_notices_dept ON public.notices (department_code);

ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Chief Admin can manage all notices" ON public.notices;
CREATE POLICY "Chief Admin can manage all notices"
  ON public.notices FOR ALL
  TO authenticated
  USING (public.current_staff_role() = 'chief_admin')
  WITH CHECK (public.current_staff_role() = 'chief_admin');

DROP POLICY IF EXISTS "HOD can manage department notices" ON public.notices;
CREATE POLICY "HOD can manage department notices"
  ON public.notices FOR ALL
  TO authenticated
  USING (
    public.current_staff_role() = 'hod'
    AND department_code = public.current_staff_department()
  )
  WITH CHECK (
    public.current_staff_role() = 'hod'
    AND department_code = public.current_staff_department()
  );

DROP POLICY IF EXISTS "Staff can read relevant notices" ON public.notices;
CREATE POLICY "Staff can read relevant notices"
  ON public.notices FOR SELECT
  TO authenticated
  USING (
    public.is_active_staff()
    AND (
      public.current_staff_role() = 'chief_admin'
      OR department_code IS NULL
      OR department_code = public.current_staff_department()
    )
  );

-- 3. Real-Time Portal Messages (Text, Emergency, Images, Files, Links)
CREATE TABLE IF NOT EXISTS public.portal_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_code TEXT REFERENCES public.departments(code) ON UPDATE CASCADE ON DELETE CASCADE,
  sender_staff_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('chief_admin', 'hod', 'teacher')),
  message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'emergency')),
  body TEXT,
  link_url TEXT,
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_kind TEXT CHECK (attachment_kind IS NULL OR attachment_kind IN ('image', 'file')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_portal_messages_dept_created
  ON public.portal_messages (department_code, created_at DESC);

ALTER TABLE public.portal_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Chief Admin can manage all portal messages" ON public.portal_messages;
CREATE POLICY "Chief Admin can manage all portal messages"
  ON public.portal_messages FOR ALL
  TO authenticated
  USING (public.current_staff_role() = 'chief_admin')
  WITH CHECK (public.current_staff_role() = 'chief_admin');

DROP POLICY IF EXISTS "Staff can read scoped portal messages" ON public.portal_messages;
CREATE POLICY "Staff can read scoped portal messages"
  ON public.portal_messages FOR SELECT
  TO authenticated
  USING (
    public.is_active_staff()
    AND (
      department_code IS NULL
      OR department_code = public.current_staff_department()
    )
  );

DROP POLICY IF EXISTS "HOD and Teacher can post scoped portal messages" ON public.portal_messages;
CREATE POLICY "HOD and Teacher can post scoped portal messages"
  ON public.portal_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_staff_role() IN ('hod', 'teacher')
    AND department_code = public.current_staff_department()
    AND sender_staff_id IN (
      SELECT id FROM public.staff_profiles WHERE auth_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Staff can delete own or dept portal messages" ON public.portal_messages;
CREATE POLICY "Staff can delete own or dept portal messages"
  ON public.portal_messages FOR DELETE
  TO authenticated
  USING (
    (
      public.current_staff_role() = 'hod'
      AND department_code = public.current_staff_department()
    )
    OR sender_staff_id IN (
      SELECT id FROM public.staff_profiles WHERE auth_user_id = auth.uid()
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notices, public.portal_messages TO authenticated;

-- Migration 003: Profile photo column for Teachers, HODs, and Chief Admin
ALTER TABLE public.staff_profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT;

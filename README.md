# Mewar University Notes Portal

Role-separated, Supabase-backed Academic Notes Portal for Mewar University featuring a Student-first Light Magenta homepage, dedicated Staff Login, one-time Chief Admin bootstrap, and department-scoped HOD/Teacher administration.

## Routes

- `/` — Default Student Login (MUR ID entry only; no staff forms or role dropdowns)
- `/staff-login` — Dedicated Staff Login (Chief Admin, HOD, Teacher only)
- `/student-dashboard` — Protected Student Dashboard
- `/chief-admin` — Protected Chief Admin Dashboard
- `/hod-dashboard` — Protected HOD Dashboard
- `/teacher-dashboard` — Protected Teacher Dashboard

## Setup & Deployment Steps

### 1. Install Prerequisites
Ensure **Node.js 20+** and **npm** are installed on your machine.

### 2. Apply Supabase SQL Migrations & Seed Data
Run these SQL files in order inside your Supabase project's **SQL Editor** (or via `supabase db push`):

1. `supabase/migrations/001_schema_and_rls.sql` — Creates `departments`, `students`, `staff_profiles`, `system_bootstrap_state`, `academic_notes`, `audit_logs`, integrity triggers (`uniq_single_chief_admin`, `guard_chief_admin_integrity`), and strict Row-Level Security (RLS) policies.
2. `supabase/seed/001_seed_departments_and_notes.sql` — Seeds the 17 university departments and starter academic notes.
3. `supabase/seed/002_seed_students.sql` — Seeds **4,383** unique valid student MUR ID records parsed from `supabase/data/students.csv` (idempotent `ON CONFLICT (mur_id) DO UPDATE`).

### 3. Configure Backend Environment
```bash
cd server
cp .env.example .env
```
Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and a 64+ character `STUDENT_SESSION_SECRET`.

### 4. Install Dependencies & Run One-Time Chief Admin Bootstrap
```bash
cd server
npm install
npm run bootstrap:chief-admin
```
The bootstrap script:
- Provisions the single initial Chief Admin (`ASHOKKUMARGADIYA301126` / `Ashok Kumar Gadiya`) using Supabase Auth password hashing.
- Locks itself permanently in `public.system_bootstrap_state` (`bootstrap_locked = true`).
- Is idempotent — subsequent runs exit cleanly without modifying or duplicating the Chief Admin account.

### 5. Start Backend & Frontend
Terminal 1 (Express API on port 4000):
```bash
cd server
npm run dev
```

Terminal 2 (React + Vite frontend on port 5173):
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

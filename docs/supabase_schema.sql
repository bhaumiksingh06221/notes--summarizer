-- ==============================================================================
-- CogniStudy AI — Supabase SQL Database Schema
-- Paste this script into your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql/new
-- ==============================================================================

-- 1. Students Table
CREATE TABLE IF NOT EXISTS public.students (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    profile JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Sessions Table
CREATE TABLE IF NOT EXISTS public.sessions (
    token TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON public.sessions (token);
CREATE INDEX IF NOT EXISTS idx_sessions_student ON public.sessions (student_id);

-- 3. Study Items Table (Notes, Flashcards, Quizzes, Mind Maps)
CREATE TABLE IF NOT EXISTS public.study_items (
    id TEXT NOT NULL,
    student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (student_id, id)
);
CREATE INDEX IF NOT EXISTS idx_study_items_student ON public.study_items (student_id);
CREATE INDEX IF NOT EXISTS idx_study_items_type ON public.study_items (type);

-- 4. Activities Table (Dashboard Activity Timeline)
CREATE TABLE IF NOT EXISTS public.activities (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    data JSONB NOT NULL,
    created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activities_student ON public.activities (student_id);

-- 5. Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    time TEXT NOT NULL,
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_student ON public.notifications (student_id);

-- 6. Planner Tasks
CREATE TABLE IF NOT EXISTS public.planner_tasks (
    id TEXT NOT NULL,
    student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT 'Notes',
    done BOOLEAN NOT NULL DEFAULT FALSE,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (student_id, id)
);
CREATE INDEX IF NOT EXISTS idx_planner_tasks_student ON public.planner_tasks (student_id);

-- 7. Pomodoro Focus Statistics
CREATE TABLE IF NOT EXISTS public.pomodoro_stats (
    student_id TEXT PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
    sessions INTEGER NOT NULL DEFAULT 0,
    minutes INTEGER NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION public.record_pomodoro_session(p_student_id TEXT, p_minutes INTEGER)
RETURNS JSONB
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
    INSERT INTO public.pomodoro_stats AS current_stats (student_id, sessions, minutes)
    VALUES (p_student_id, 1, GREATEST(1, p_minutes))
    ON CONFLICT (student_id) DO UPDATE
      SET sessions = current_stats.sessions + 1,
          minutes = current_stats.minutes + EXCLUDED.minutes
    RETURNING jsonb_build_object('sessions', sessions, 'minutes', minutes);
$$;
REVOKE ALL ON FUNCTION public.record_pomodoro_session(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_pomodoro_session(TEXT, INTEGER) TO service_role;

-- Enable Row Level Security (RLS) for data protection
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pomodoro_stats ENABLE ROW LEVEL SECURITY;

-- Allow full access to service_role (used securely by your backend server)
CREATE POLICY "Service Role Access Students" ON public.students FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Service Role Access Sessions" ON public.sessions FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Service Role Access Study Items" ON public.study_items FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Service Role Access Activities" ON public.activities FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Service Role Access Notifications" ON public.notifications FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Service Role Access Planner Tasks" ON public.planner_tasks;
CREATE POLICY "Service Role Access Planner Tasks" ON public.planner_tasks FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Service Role Access Pomodoro Stats" ON public.pomodoro_stats;
CREATE POLICY "Service Role Access Pomodoro Stats" ON public.pomodoro_stats FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Schema creation complete. Tables start clean with zero demo content.

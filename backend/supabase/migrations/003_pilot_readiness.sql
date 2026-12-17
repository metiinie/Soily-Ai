-- Soily Phase 1: Pilot Readiness (needs_visit flag on plots + advice_feedback table with RLS)

ALTER TABLE public.plots
  ADD COLUMN IF NOT EXISTS needs_visit BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS needs_visit_note TEXT,
  ADD COLUMN IF NOT EXISTS needs_visit_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.advice_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  screen TEXT NOT NULL CHECK (screen IN ('snapshot', 'plan', 'explain')),
  helpful BOOLEAN,
  problem_report TEXT,
  language TEXT NOT NULL CHECK (language IN ('en', 'am', 'om')) DEFAULT 'en',
  plan_id UUID,
  message_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS advice_feedback_plot_idx ON public.advice_feedback (plot_id, created_at DESC);

ALTER TABLE public.advice_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "advice_feedback_own_all" ON public.advice_feedback
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

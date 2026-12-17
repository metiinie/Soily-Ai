-- Soily Phase 0 Hook: plot_events table for future alerts & notifications
CREATE TABLE IF NOT EXISTS public.plot_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'system',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS plot_events_plot_idx ON public.plot_events (plot_id, created_at DESC);
CREATE INDEX IF NOT EXISTS plot_events_owner_idx ON public.plot_events (owner_id);

ALTER TABLE public.plot_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plot_events_own_all" ON public.plot_events
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

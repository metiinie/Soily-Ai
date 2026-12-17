-- Soily Phase 5: Learning with Uncertainty (Prediction Logs, Soil Calibrations, Plan Estimates)

ALTER TABLE public.season_plans
  ADD COLUMN IF NOT EXISTS yield_estimate JSONB,
  ADD COLUMN IF NOT EXISTS profit_estimate JSONB,
  ADD COLUMN IF NOT EXISTS history_summary JSONB;

CREATE TABLE IF NOT EXISTS public.prediction_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES public.season_plans(id) ON DELETE SET NULL,
  season TEXT NOT NULL CHECK (season IN ('Meher', 'Belg')),
  year INT NOT NULL,
  crop TEXT NOT NULL,
  model_version TEXT NOT NULL,
  is_baseline BOOLEAN NOT NULL DEFAULT true,
  yield_range_q JSONB NOT NULL,
  profit_range_etb JSONB,
  confidence TEXT NOT NULL CHECK (confidence IN ('low', 'medium', 'high')),
  reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  estimated_at TIMESTAMPTZ NOT NULL,
  actual_harvest_id UUID REFERENCES public.harvest_records(id) ON DELETE SET NULL,
  actual_yield_q NUMERIC(10, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS prediction_logs_plot_idx ON public.prediction_logs (plot_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.soil_calibrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('lab', 'test_strip')),
  measured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ph NUMERIC(4, 2),
  organic_carbon NUMERIC(6, 2),
  nitrogen NUMERIC(6, 2),
  phosphorus NUMERIC(7, 2),
  potassium NUMERIC(7, 2),
  texture TEXT,
  provider_snapshot_id UUID REFERENCES public.soil_snapshots(id) ON DELETE SET NULL,
  comparison_deltas JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS soil_calibrations_plot_idx ON public.soil_calibrations (plot_id, measured_at DESC);

ALTER TABLE public.prediction_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.soil_calibrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "prediction_logs_own_all" ON public.prediction_logs
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "soil_calibrations_own_all" ON public.soil_calibrations
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

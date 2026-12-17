-- Soily Phase 2 ("Watch"): season_activities, plot_indicators, and plot muted_alert_types

ALTER TABLE public.plots
  ADD COLUMN IF NOT EXISTS muted_alert_types JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.season_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  season TEXT NOT NULL CHECK (season IN ('Meher', 'Belg')),
  year INT NOT NULL,
  crop TEXT NOT NULL,
  planting_date DATE,
  activity_type TEXT NOT NULL CHECK (activity_type IN ('planting', 'fertilizer', 'weeding', 'compost', 'irrigation', 'other')),
  input_type TEXT DEFAULT '',
  amount TEXT DEFAULT '',
  activity_date DATE NOT NULL,
  notes TEXT DEFAULT '',
  voice_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS season_activities_plot_idx ON public.season_activities (plot_id, activity_date DESC);

CREATE TABLE IF NOT EXISTS public.plot_indicators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  observed_date DATE NOT NULL,
  crop TEXT NOT NULL,
  crop_stage_id TEXT NOT NULL,
  days_after_planting INT,
  rain_7d_mm NUMERIC(8, 2),
  rain_status TEXT NOT NULL CHECK (rain_status IN ('low', 'normal', 'high', 'no_data')),
  weather_confidence TEXT NOT NULL CHECK (weather_confidence IN ('low', 'medium', 'high')),
  ndvi_range JSONB,
  peer_median_ndvi NUMERIC(5, 3),
  vegetation_status TEXT NOT NULL CHECK (vegetation_status IN ('below_normal', 'normal', 'above_normal', 'no_data')),
  satellite_confidence TEXT NOT NULL CHECK (satellite_confidence IN ('low', 'medium', 'high')),
  raw_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (plot_id, observed_date)
);

CREATE INDEX IF NOT EXISTS plot_indicators_plot_idx ON public.plot_indicators (plot_id, observed_date DESC);

ALTER TABLE public.season_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plot_indicators ENABLE ROW LEVEL SECURITY;

CREATE POLICY "season_activities_own_all" ON public.season_activities
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "plot_indicators_own_all" ON public.plot_indicators
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

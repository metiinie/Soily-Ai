-- Soily Phase 0 - Initial Schema with PostGIS and Row-Level Security (RLS)
-- Run in Supabase SQL editor or via Supabase CLI migrations.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('farmer', 'agent')) DEFAULT 'farmer',
  language TEXT NOT NULL CHECK (language IN ('en', 'am', 'om')) DEFAULT 'en',
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Farmers
CREATE TABLE IF NOT EXISTS public.farmers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  village_or_woreda TEXT NOT NULL,
  consent_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Plots (geometry supports Point or Polygon in WGS84 / EPSG:4326)
CREATE TABLE IF NOT EXISTS public.plots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  geometry geometry(Geometry, 4326) NOT NULL,
  geometry_geojson JSONB NOT NULL,
  area_ha NUMERIC(10, 4) NOT NULL DEFAULT 0.25,
  last_crop TEXT DEFAULT '',
  inputs_used TEXT DEFAULT '',
  problems TEXT DEFAULT '',
  needs_visit BOOLEAN NOT NULL DEFAULT false,
  needs_visit_note TEXT,
  needs_visit_at TIMESTAMPTZ,
  muted_alert_types JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS plots_geom_idx ON public.plots USING GIST (geometry);
CREATE INDEX IF NOT EXISTS plots_owner_idx ON public.plots (owner_id);

-- 4. Plot Media (private photos & voice answers)
CREATE TABLE IF NOT EXISTS public.plot_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('soil_photo', 'voice_answer')),
  question_key TEXT,
  storage_path TEXT NOT NULL,
  transcript TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Soil Snapshots
CREATE TABLE IF NOT EXISTS public.soil_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  depth TEXT NOT NULL DEFAULT '0-20cm',
  properties JSONB NOT NULL,
  photo_cues JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Season Plans
CREATE TABLE IF NOT EXISTS public.season_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  season TEXT NOT NULL CHECK (season IN ('Meher', 'Belg')),
  year INT NOT NULL,
  crop TEXT NOT NULL,
  ranked_options JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  rules_version TEXT NOT NULL,
  source_system TEXT NOT NULL DEFAULT 'SAMPLE',
  validated BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Messages (Explain screen Q&A)
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  text TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en', 'am', 'om')) DEFAULT 'en',
  audio_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Harvest Records
CREATE TABLE IF NOT EXISTS public.harvest_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  season TEXT NOT NULL CHECK (season IN ('Meher', 'Belg')),
  year INT NOT NULL,
  crop TEXT NOT NULL,
  yield_quintal NUMERIC(10, 2) NOT NULL,
  total_cost_etb NUMERIC(12, 2) NOT NULL,
  price_etb_per_quintal NUMERIC(10, 2) NOT NULL,
  estimated_yield_quintal NUMERIC(10, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Plot Events (hook for future alerts, weather warnings, satellite cues)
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

-- 10. Advice Feedback ("Was this helpful?" + "Report a problem")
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

-- 11. Season Activities (Watch season log)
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

-- 12. Plot Indicators (Watch daily condition vs crop stage normal)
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

-- 13. Channel Links (Telegram, SMS, IVR phone linking + opt-in/opt-out)
CREATE TABLE IF NOT EXISTS public.channel_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('telegram', 'sms', 'ivr')),
  phone_e164 TEXT NOT NULL,
  external_user_id TEXT,
  language TEXT NOT NULL CHECK (language IN ('en', 'am', 'om')) DEFAULT 'en',
  status TEXT NOT NULL CHECK (status IN ('pending', 'opted_in', 'opted_out')) DEFAULT 'pending',
  opted_in_at TIMESTAMPTZ,
  opted_out_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS channel_links_plot_idx ON public.channel_links (plot_id);
CREATE INDEX IF NOT EXISTS channel_links_phone_idx ON public.channel_links (channel, phone_e164);

-- 14. Channel Sessions (multi-step harvest Q&A + read-back confirmation state)
CREATE TABLE IF NOT EXISTS public.channel_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel_link_id UUID NOT NULL REFERENCES public.channel_links(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  step TEXT NOT NULL,
  pending_value NUMERIC(12, 2),
  draft_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. Channel Logs (delivery + spend audit for speech, SMS, IVR minutes)
CREATE TABLE IF NOT EXISTS public.channel_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plot_id UUID NOT NULL REFERENCES public.plots(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('telegram', 'sms', 'ivr')),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  message_text TEXT NOT NULL,
  audio_path TEXT,
  units_used NUMERIC(8, 2) NOT NULL DEFAULT 1,
  unit_kind TEXT NOT NULL CHECK (unit_kind IN ('message', 'sms', 'ivr_minute', 'speech')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS channel_logs_owner_idx ON public.channel_logs (owner_id, created_at DESC);

-- ==============================================================================
-- Row-Level Security (RLS)
-- Users see ONLY their own profile, farmers, plots, media, snapshots, plans,
-- messages, and harvest records.
-- ==============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plot_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.soil_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.harvest_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plot_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advice_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plot_indicators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_own_all" ON public.profiles
  FOR ALL USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "farmers_own_all" ON public.farmers
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "plots_own_all" ON public.plots
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "plot_media_own_all" ON public.plot_media
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "soil_snapshots_own_all" ON public.soil_snapshots
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "season_plans_own_all" ON public.season_plans
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "messages_own_all" ON public.messages
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "harvest_records_own_all" ON public.harvest_records
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "plot_events_own_all" ON public.plot_events
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "advice_feedback_own_all" ON public.advice_feedback
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "season_activities_own_all" ON public.season_activities
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "plot_indicators_own_all" ON public.plot_indicators
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "channel_links_own_all" ON public.channel_links
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "channel_sessions_own_all" ON public.channel_sessions
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "channel_logs_own_all" ON public.channel_logs
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- ==============================================================================
-- Private Storage Bucket for photos and audio
-- ==============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('plot-media', 'plot-media', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "plot_media_storage_owner_select" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'plot-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "plot_media_storage_owner_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'plot-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "plot_media_storage_owner_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'plot-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

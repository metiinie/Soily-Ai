-- Soily Phase 0 - Initial Schema with PostGIS and Row-Level Security (RLS)
-- Run in Supabase SQL editor or via Supabase CLI migrations.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('farmer', 'agent', 'partner')) DEFAULT 'farmer',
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

-- 16. Organizations (cooperative, union, NGO) & Memberships
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  org_type TEXT NOT NULL CHECK (org_type IN ('cooperative', 'union', 'ngo')),
  region_or_woreda TEXT DEFAULT '',
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'agent', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id)
);

ALTER TABLE public.farmers
  ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS org_consent_at TIMESTAMPTZ;

ALTER TABLE public.plots
  ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;

ALTER TABLE public.season_plans
  ADD COLUMN IF NOT EXISTS yield_estimate JSONB,
  ADD COLUMN IF NOT EXISTS profit_estimate JSONB,
  ADD COLUMN IF NOT EXISTS history_summary JSONB;

-- 17. Prediction Logs (every yield & profit estimate logged for harvest comparison)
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

-- 18. Soil Calibrations (lab or test-strip ground truth vs soil provider)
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
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prediction_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.soil_calibrations ENABLE ROW LEVEL SECURITY;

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

CREATE POLICY "prediction_logs_own_all" ON public.prediction_logs
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "soil_calibrations_own_all" ON public.soil_calibrations
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "organizations_member_select" ON public.organizations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.organization_members m
      WHERE m.org_id = id AND m.user_id = auth.uid()
    )
  );

CREATE POLICY "organizations_creator_manage" ON public.organizations
  FOR ALL USING (auth.uid() = created_by) WITH CHECK (auth.uid() = created_by);

CREATE POLICY "org_members_self_or_admin" ON public.organization_members
  FOR ALL USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.organization_members m
      WHERE m.org_id = org_id AND m.user_id = auth.uid() AND m.role = 'admin'
    )
  );

-- Org admins & agents can view consented plots & harvest records in their org; members see only their own
CREATE POLICY "plots_org_consented_read" ON public.plots
  FOR SELECT USING (
    org_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.organization_members m
      WHERE m.org_id = plots.org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('admin', 'agent')
    )
    AND EXISTS (
      SELECT 1 FROM public.farmers f
      WHERE f.id = plots.farmer_id AND f.org_consent_at IS NOT NULL
    )
  );

CREATE POLICY "harvest_org_consented_read" ON public.harvest_records
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.plots p
      JOIN public.farmers f ON f.id = p.farmer_id
      JOIN public.organization_members m ON m.org_id = p.org_id
      WHERE p.id = harvest_records.plot_id
        AND m.user_id = auth.uid()
        AND m.role IN ('admin', 'agent')
        AND f.org_consent_at IS NOT NULL
    )
  );

-- 19. Partner Integrations, Consent Grants & Audit Logs (Phase 6)
CREATE TABLE IF NOT EXISTS public.consent_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  partner_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  partner_email TEXT NOT NULL,
  partner_name TEXT NOT NULL,
  partner_kind TEXT NOT NULL CHECK (partner_kind IN ('lender', 'insurer', 'agronomy_partner', 'other')) DEFAULT 'lender',
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
  consent_language TEXT NOT NULL CHECK (consent_language IN ('en', 'am', 'om')) DEFAULT 'en',
  consent_text TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.consent_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  grant_id UUID NOT NULL REFERENCES public.consent_grants(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL DEFAULT 'share-link',
  action TEXT NOT NULL CHECK (action IN ('grant', 'revoke', 'view', 'pdf_download', 'link_access')),
  scopes_accessed JSONB NOT NULL DEFAULT '[]'::jsonb,
  channel TEXT NOT NULL DEFAULT 'app',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  adapter_kind TEXT NOT NULL CHECK (adapter_kind IN ('agronomy_guidance', 'partner_channel')),
  partner_name TEXT NOT NULL,
  doc_reference TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL CHECK (mode IN ('mock', 'documented_live')) DEFAULT 'mock',
  configured BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.consent_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "consent_grants_owner_all" ON public.consent_grants
  FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE POLICY "consent_grants_partner_select_active" ON public.consent_grants
  FOR SELECT USING (
    partner_user_id = auth.uid()
    AND revoked_at IS NULL
    AND expires_at > now()
  );

CREATE POLICY "consent_audit_owner_all" ON public.consent_audit_logs
  FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE POLICY "consent_audit_partner_insert_active" ON public.consent_audit_logs
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.consent_grants g
      WHERE g.id = consent_audit_logs.grant_id
        AND g.partner_user_id = auth.uid()
        AND g.revoked_at IS NULL
        AND g.expires_at > now()
    )
  );

CREATE POLICY "partner_integrations_owner_all" ON public.partner_integrations
  FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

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

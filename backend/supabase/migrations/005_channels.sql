-- Soily Phase 3: Non-Smartphone Channels (Telegram, SMS, IVR), Opt-in/Opt-out, Harvest Sessions & Spend Logs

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

ALTER TABLE public.channel_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "channel_links_own_all" ON public.channel_links
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "channel_sessions_own_all" ON public.channel_sessions
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "channel_logs_own_all" ON public.channel_logs
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

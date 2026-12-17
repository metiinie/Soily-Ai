-- Soily Partner Integrations, Consent Center & Read-Only Partner Access
-- Run after 007_learning.sql

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('farmer', 'agent', 'partner'));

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

CREATE INDEX IF NOT EXISTS consent_grants_owner_idx ON public.consent_grants (owner_id, farmer_id);
CREATE INDEX IF NOT EXISTS consent_grants_partner_idx ON public.consent_grants (partner_user_id, partner_email);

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

CREATE INDEX IF NOT EXISTS consent_audit_grant_idx ON public.consent_audit_logs (grant_id, created_at DESC);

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

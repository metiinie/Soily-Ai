-- Soily Phase 4: Organizations (cooperative, union, NGO) with admin/agent/member roles, consent & RLS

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

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;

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

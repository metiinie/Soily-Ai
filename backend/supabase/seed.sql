-- Soily Phase 0 - Seed Data (3 farmers, 3 plots at plausible Ethiopian locations)
-- Replace :demo_user_id with a valid auth.users UUID when seeding a live Supabase instance.
-- Note: In zero-key local mode, src/lib/data/seed-data.ts automatically seeds these records.

DO $$
DECLARE
  v_owner UUID := '00000000-0000-0000-0000-000000000001';
  v_farmer_1 UUID := '11111111-1111-1111-1111-111111111101';
  v_farmer_2 UUID := '11111111-1111-1111-1111-111111111102';
  v_farmer_3 UUID := '11111111-1111-1111-1111-111111111103';
  v_plot_1 UUID := '22222222-2222-2222-2222-222222222201';
  v_plot_2 UUID := '22222222-2222-2222-2222-222222222202';
  v_plot_3 UUID := '22222222-2222-2222-2222-222222222203';
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_owner) THEN
    INSERT INTO public.farmers (id, owner_id, name, village_or_woreda, consent_at) VALUES
      (v_farmer_1, v_owner, 'Bekele Tadesse', 'Ada''a Woreda, East Shoa', now() - interval '30 days'),
      (v_farmer_2, v_owner, 'Chaltu Gemechu', 'Bako Tibe, West Shoa', now() - interval '21 days'),
      (v_farmer_3, v_owner, 'Almaz Ayele', 'Debre Berhan Zuria, North Shoa', now() - interval '14 days')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.plots (id, owner_id, farmer_id, name, geometry, geometry_geojson, area_ha, last_crop, inputs_used, problems) VALUES
      (
        v_plot_1, v_owner, v_farmer_1, 'Denkaka Tef Plot',
        ST_SetSRID(ST_MakePoint(38.9833, 8.7500), 4326),
        '{"type":"Point","coordinates":[38.9833,8.75]}'::jsonb,
        0.75, 'Chickpea', '100 kg NPS', 'Waterlogging in heavy rain'
      ),
      (
        v_plot_2, v_owner, v_farmer_2, 'Bako Valley Maize',
        ST_SetSRID(ST_MakePoint(37.0583, 9.1244), 4326),
        '{"type":"Point","coordinates":[37.0583,9.1244]}'::jsonb,
        1.10, 'Maize', 'Compost + Urea', 'Striga and mild sheet erosion'
      ),
      (
        v_plot_3, v_owner, v_farmer_3, 'Highland Wheat Terrace',
        ST_SetSRID(ST_MakePoint(39.5326, 9.6795), 4326),
        '{"type":"Point","coordinates":[39.5326,9.6795]}'::jsonb,
        0.55, 'Faba Bean', 'NPS at sowing', 'Acidic upper ridge'
      )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

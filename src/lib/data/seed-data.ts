import type { Farmer, Plot, SoilSnapshot, UserProfile } from "@/lib/types";

export const DEMO_FARMER_USER_ID = "00000000-0000-0000-0000-000000000001";
export const DEMO_AGENT_USER_ID = "00000000-0000-0000-0000-000000000002";

export const SEED_USERS: Array<UserProfile & { password: string }> = [
  {
    id: DEMO_FARMER_USER_ID,
    email: "farmer@soily.demo",
    password: "demo-password",
    role: "farmer",
    language: "en",
    full_name: "Bekele Tadesse",
  },
  {
    id: DEMO_AGENT_USER_ID,
    email: "agent@soily.demo",
    password: "demo-password",
    role: "agent",
    language: "en",
    full_name: "Tigist Mekonnen (DA)",
  },
];

export const SEED_FARMERS: Farmer[] = [
  {
    id: "11111111-1111-1111-1111-111111111101",
    owner_id: DEMO_FARMER_USER_ID,
    name: "Bekele Tadesse",
    village_or_woreda: "Ada'a Woreda, East Shoa",
    consent_at: "2026-01-15T08:30:00.000Z",
    created_at: "2026-01-15T08:30:00.000Z",
  },
  {
    id: "11111111-1111-1111-1111-111111111102",
    owner_id: DEMO_AGENT_USER_ID,
    name: "Chaltu Gemechu",
    village_or_woreda: "Bako Tibe, West Shoa",
    consent_at: "2026-01-20T09:15:00.000Z",
    created_at: "2026-01-20T09:15:00.000Z",
  },
  {
    id: "11111111-1111-1111-1111-111111111103",
    owner_id: DEMO_AGENT_USER_ID,
    name: "Almaz Ayele",
    village_or_woreda: "Debre Berhan Zuria, North Shoa",
    consent_at: "2026-01-22T10:00:00.000Z",
    created_at: "2026-01-22T10:00:00.000Z",
  },
];

export const SEED_PLOTS: Plot[] = [
  {
    id: "22222222-2222-2222-2222-222222222201",
    owner_id: DEMO_FARMER_USER_ID,
    farmer_id: "11111111-1111-1111-1111-111111111101",
    farmer_name: "Bekele Tadesse",
    village_or_woreda: "Ada'a Woreda, East Shoa",
    name: "Denkaka Tef Plot",
    geometry: { type: "Point", coordinates: [38.9833, 8.75] },
    area_ha: 0.75,
    last_crop: "Chickpea",
    inputs_used: "100 kg NPS",
    problems: "Waterlogging in heavy rain",
    created_at: "2026-01-15T08:35:00.000Z",
  },
  {
    id: "22222222-2222-2222-2222-222222222202",
    owner_id: DEMO_AGENT_USER_ID,
    farmer_id: "11111111-1111-1111-1111-111111111102",
    farmer_name: "Chaltu Gemechu",
    village_or_woreda: "Bako Tibe, West Shoa",
    name: "Bako Valley Maize",
    geometry: { type: "Point", coordinates: [37.0583, 9.1244] },
    area_ha: 1.1,
    last_crop: "Maize",
    inputs_used: "Compost + Urea",
    problems: "Striga and mild sheet erosion",
    created_at: "2026-01-20T09:20:00.000Z",
  },
  {
    id: "22222222-2222-2222-2222-222222222203",
    owner_id: DEMO_AGENT_USER_ID,
    farmer_id: "11111111-1111-1111-1111-111111111103",
    farmer_name: "Almaz Ayele",
    village_or_woreda: "Debre Berhan Zuria, North Shoa",
    name: "Highland Wheat Terrace",
    geometry: { type: "Point", coordinates: [39.5326, 9.6795] },
    area_ha: 0.55,
    last_crop: "Faba Bean",
    inputs_used: "NPS at sowing",
    problems: "Acidic upper ridge",
    created_at: "2026-01-22T10:10:00.000Z",
  },
];

export const SEED_SNAPSHOTS: SoilSnapshot[] = [
  {
    id: "33333333-3333-3333-3333-333333333301",
    owner_id: DEMO_FARMER_USER_ID,
    plot_id: "22222222-2222-2222-2222-222222222201",
    source: "mock (demo seed)",
    depth: "0-20cm",
    properties: {
      ph: { value: 6.4, unit: "pH", uncertainty: 0.35, confidence: "high" },
      organic_carbon: { value: 14.2, unit: "g/kg", uncertainty: 3.8, confidence: "medium" },
      clay: { value: 46, unit: "%", uncertainty: 6, confidence: "medium" },
      sand: { value: 22, unit: "%", uncertainty: 6, confidence: "medium" },
      silt: { value: 32, unit: "%", uncertainty: 7, confidence: "medium" },
      texture: { value: "Clay", unit: "USDA class", uncertainty: "derived", confidence: "medium" },
      nitrogen: { value: 1.4, unit: "g/kg", uncertainty: 0.4, confidence: "medium" },
    },
    photo_cues: {
      indicative: true,
      colour: "Dark grey / black",
      surface_condition: "Cracking when dry",
      erosion_signs: "None visible",
      confidence: "medium",
    },
    fetched_at: "2026-01-15T08:36:00.000Z",
  },
];

# Soilly External Data Licences & Rate Limits

All external services sit behind provider interfaces with zero-key deterministic mocks (`backend/src/providers/`).

| Service | Target Dataset / API | Licence & Attribution | Caching & Rate Limits | Missing / Cloudy Policy |
|---|---|---|---|---|
| **Soil** | iSDAsoil v2 (`api.isda-africa.com`), ISRIC SoilGrids v2.0 | iSDAsoil API terms (registration required); SoilGrids CC BY 4.0 | Cached per plot in `soil_snapshots` (`POST /snapshot` uses cache unless `force: true`) | Always includes `low` / `medium` / `high` confidence; fallback chain `isdasoil -> soilgrids -> mock` |
| **Weather (Watch)** | CHIRPS (UCSB Climate Hazards Center) / Open-Meteo | CHIRPS public domain / CC BY 4.0; Open-Meteo CC BY 4.0 (non-commercial) | Cached 6 hours per rounded coordinate + `observed_date` (`ProviderTtlCache`) | Shows confidence level (`low`/`medium`); no fabricated rainfall numbers |
| **Satellite (Watch)** | Copernicus Sentinel-2 L2A NDVI | Open & Free Copernicus Data (CC BY-SA 3.0 IGO) | Cached 24 hours per rounded coordinate + `observed_date` (`ProviderTtlCache`) | Cloud cover `> 40%` or missing observation returns `status: "no_data"`, `ndvi_range: null`, and never fires `vegetation_drop` alerts |
| **Speech & LLM** | Addis AI (`am`/`om`), OpenAI-compatible | Commercial API terms; keys server-side only | Daily per-user & global spending caps enforced in `usage-caps.ts` (`429 USAGE_CAP_EXCEEDED`) | Falls back to text-only (`SPEECH_PROVIDER=none`) or refuses out-of-scope questions |
| **Messaging / Push** | Web Push / SMS / Voice gateway | Operator-configured | Alert limits (`max_alerts_per_plot_per_day = 2`, `max_alerts_per_plot_per_week = 3`, per-rule cooldowns) + user mute controls | Alerts suppressed cleanly when muted or within cooldown |

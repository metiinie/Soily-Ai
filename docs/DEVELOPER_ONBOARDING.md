# Soilly Developer Onboarding

Welcome! Soilly is a plot-level agricultural decision-support PWA for smallholder farmers and development agents in Ethiopia.

Read [`docs/CONTEXT.md`](CONTEXT.md) before starting any task.

---

## 1. Local Zero-Key Setup

```bash
# Terminal 1 — Backend API (http://127.0.0.1:4000)
cd backend
npm install
npm run build
npm start

# Terminal 2 — Frontend PWA (http://127.0.0.1:3000)
cd frontend
npm install
npm run dev
```

All 7 external service categories (`soil`, `speech`, `llm`, `vision`, `weather`, `satellite`, `messaging`) + partner integrations run on deterministic local mocks with **no API keys** required.

---

## 2. Running Tests, Scans, Load Test & Smoke Test

```bash
# Backend TypeScript build + Vitest suites
cd backend
npm run build
npm test

# Load test against main flows (plots, plan, explain, ops)
npm run load-test

# Backup & restore drill
npm run backup
npm run restore -- --to ./.soily-data-restored

# Root security & smoke checks
cd ..
node scripts/secret-scan.mjs
node scripts/smoke-test.mjs

# Frontend i18n CSV export, typecheck & production build
cd frontend
npm run i18n:export-csv
npx tsc --noEmit
npm run build
```

---

## 3. Adding a New Language (Config & Translation Task Only)

Soilly loads supported languages from [`config/languages.json`](../config/languages.json). Adding e.g. **Tigrinya (`ti`)** or **Somali (`so`)** requires **no React, TypeScript, or router code changes**:

1. **Register the language in [`config/languages.json`](../config/languages.json):**
   ```json
   {
     "code": "ti",
     "label": "ትግ",
     "name": "Tigrinya",
     "nativeName": "ትግርኛ",
     "rtl": false,
     "speechSupported": false
   }
   ```
2. **Add the translation file at `frontend/src/i18n/ti.json`:**
   - Copy `frontend/src/i18n/en.json` to `frontend/src/i18n/ti.json`.
   - Set `"_meta": { "language": "ti", "status": "NEEDS NATIVE REVIEW" }`.
   - Translate values (any omitted keys automatically fall back to English).
3. **Export for native review:**
   - Run `cd frontend && npm run i18n:export-csv` — the new language columns automatically appear in [`docs/translations-needs-native-review.csv`](translations-needs-native-review.csv).
4. **Update crop/alert rule messages (optional):** Add the corresponding `"ti"` / `"so"` text keys in `backend/data/agronomy_rules.json`, `crop_calendar.json`, and `alert_rules.json` when validated agronomic translations are ready.

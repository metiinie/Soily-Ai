# Soilly context (read this before every task)

Soilly is a plot-level decision-support agent for smallholder farmers and development agents in Ethiopia. It remembers each plot, recommends what to do this season, explains why in the farmer's language, and learns from the harvest.

## Guiding Product Principle
**Plot-first. Decision-driven. Explainable. Harvest-informed.**
- **Remembers each plot:** Every plot has its own soil information, location, crops, history, and farmer records.
- **Recommends what to do:** Provides seasonal, crop-specific recommendations based on available agricultural data.
- **Explains why:** Uses conversational AI, voice, and local languages to make recommendations understandable.
- **Learns from harvest:** Records yield, costs, and selling prices to improve future insights through analytics and validated feedback — never automatically changing agronomic rules based on a few farmers' results.

## Rules
- **Never invent agronomy.** Guidance comes only from data files (e.g. `backend/data/agronomy_rules.json`) that have a `validated` flag. Show `"Demo guidance, not validated"` whenever `validated` is `false`.
- **Photos give cues only, never nutrient numbers.** Every soil value, indicator and estimate shows a confidence level or a range.
- **Mobile-first, low bandwidth, voice-first, low-literacy-friendly.** Languages: English (`en`, dev), Amharic (`am`, Ge'ez), Afaan Oromo (`om`, Latin). All UI text in i18n files; machine translations marked `NEEDS NATIVE REVIEW`.
- **Provider interfaces with mocks.** Every external service (`soil`, `speech`, `llm`, `vision`, `weather`, `satellite`, `messaging`) sits behind a provider interface with a mock. The app runs on mocks with no keys.
- **Privacy:** Consent recorded with timestamp, private by default, row-level security (RLS), provider keys on the server only.
- **Units & Seasons:** quintal (100 kg), ETB. Seasons: `Meher` and `Belg`.
- **Stack:** Next.js + TypeScript + Tailwind PWA; Node.js HTTP API + local SQLite (`node:sqlite`) & local private media storage; Zod; Vitest; Playwright.
- **Working style:** Plan first, small steps, keep the app running, test the logic, update `README.md` and `docs/CHANGELOG.md` at the end of each phase. Do not add features or libraries outside the phase brief.

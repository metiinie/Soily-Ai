# Soilly Pilot Plan (Pre-Pilot Working Draft)

**Release Status:** **BLOCKED (Pre-Pilot Preparation Only)** — do not recruit farmers or deploy to production until Confirmed Pilot Details below are signed off.

### A. Proposed Pilot Planning Assumptions (Unconfirmed — Subject to Partner Approval)
- **Proposed Season / Scale:** Meher season, 10–20 farmers/plots, 2–3 Development Agents (DAs).
- **Proposed Crops / Languages:** Tef and wheat; Amharic (Ge'ez) and Afaan Oromo (Latin).
- **Proposed Geography (Unresolved Conflict):** Current proposal suggests **Amhara and Oromia**, whereas an earlier planning draft suggested **Dire Dawa**. *No pilot woreda or kebele has been approved yet.*
- **Provider Test Sites Only:** `Ada'a`, `Lume`, `Bako`, and `Debre Berhan` are proposed GIS/soil test coordinates in code/scripts, **not** confirmed pilot sites.

### B. Confirmed Pilot Details (Required Before Launch — Currently Unconfirmed)

| Field | Status | Confirmed Value |
|---|---|---|
| **Confirmed Region / Woreda / Kebele(s)** | **UNCONFIRMED** | `[CONFIRM BEFORE RECRUITING]` |
| **Confirmed Season & Target Dates** | **UNCONFIRMED** | `[CONFIRM BEFORE RECRUITING]` |
| **Confirmed Crops & Languages** | **UNCONFIRMED** | `[CONFIRM BEFORE RECRUITING]` |
| **Cooperative / Union Partner & Kebele Focal Point** | **UNCONFIRMED** | `[CONFIRM PARTNER, NAME, ROLE & CONTACT]` |
| **Assigned Pilot Lead & Organization** | **UNCONFIRMED** | `[CONFIRM ORG, PERSON & CONTACT]` |
| **MoA / EIAR / HaFAS Rule Validation Decision** | **UNCONFIRMED (Locked to Sample)** | `[PATH A APPROVED RULES OR PATH B USABILITY-ONLY PILOT]` |

> **Agronomy & Safety Rule:** While `backend/data/agronomy_rules.json` has `"validated": false`, Soilly displays the **"Demo guidance, not validated"** banner on every plan. Harvest records inform plot analytics and validated feedback only — Soilly never auto-modifies agronomic rules based on a few farmers' results. Unless an authorized MoA/EIAR/HaFAS reviewer approves a specific rule package (Path A), this release stays strictly in Path B usability/record-keeping mode and must **not** be represented as validated fertilizer advice.

---

## 1. Purpose of the Pilot

Test whether Development Agents and smallholder farmers can complete Soilly's plot-level decision-support loop (**remembers each plot -> recommends what to do -> explains why -> learns from harvest**) on low-bandwidth Android phones in the field:
1. **Remember each plot:** Register a plot with timestamped consent, GPS/boundary, compressed soil photo, and 3 voice/text questions.
2. **Recommend what to do:** Review a top-20 cm **Soil Snapshot** (with `low` / `medium` / `high` confidence badges and indicative photo cues only) and a **Meher Season Plan** for **tef** or **wheat**.
3. **Explain why:** Ask **"Why?"** by voice in Amharic or Afaan Oromo grounded in the plot's soil, plan rules, and recorded history.
4. **Learn from harvest:** Record the **harvest** (quintals harvested, total ETB spent, selling price in ETB/quintal) to build plot history and yield/net-return analytics.

---

## 2. Roles & Responsibilities

### Development Agents (Proposed 2–3 DAs — Role Assignment Pending)
- Once confirmed and trained, identify volunteer farmers growing **confirmed pilot crops** in **confirmed kebeles** (do not recruit until confirmed).
- Read the farmer consent text aloud in Amharic or Afaan Oromo and record consent before collecting any plot data.
- Walk each plot (or drop a GPS pin at the field) to register the plot, take one soil surface photo, and capture the 3 short history answers (last crop, inputs used, main problems).
- Review the Soil Snapshot confidence levels and Season Plan with the farmer, and demonstrate **"Ask Why?"** using voice input and audio playback.
- Visit or follow up with the farmer after harvest to log actual yield (quintals) and finances (ETB).

### Cooperative / Kebele Focal Point (`[PLACEHOLDER]` once confirmed)
- Introduce the pilot to local farmer groups and help select a balanced mix of tef and wheat plots.
- Provide a familiar community contact channel if a farmer wants to ask questions or withdraw consent.
- Join the mid-season and end-of-season review meetings to hear aggregated feedback (individual plot records remain private unless farmers explicitly choose to share).

### Soilly Pilot Lead (`[PLACEHOLDER]`)
- Set up DA accounts, check mobile data/PWA offline behavior, and run the pre-pilot field test (voice recordings + 10-minute DA walkthrough).
- Monitor incoming pilot metrics weekly without exposing private farmer data.
- Coordinate with MoA / EIAR / HaFAS contacts to validate crop rules before moving beyond demo guidance.

---

## 3. Meher Season Timeline (Adjust exact dates per woreda)

| Phase | Target Window | Key Activities |
|---|---|---|
| **1. Pre-Pilot Prep** | `[PLACEHOLDER: e.g. May Week 1–2]` | Confirm 2–3 DAs and cooperative/kebele focal point; translate & native-review consent + key UI terms; run the 20–30 voice STT test and 10-minute DA walkthrough. |
| **2. Onboarding & Registration** | `[PLACEHOLDER: e.g. May Week 3 – June Week 2]` | DAs register 10–20 tef and wheat plots (consent, GPS/boundary, photo, 3 questions), review Soil Snapshot & Season Plan, and test 1–2 "Ask Why?" voice questions per farmer. |
| **3. Mid-Season Check-In** | `[PLACEHOLDER: e.g. August]` | Brief check-in with DAs and 5–10 farmers: did farmers remember/understand the plan? Are voice Q&A and low-bandwidth loading working reliably? |
| **4. Harvest Recording** | `[PLACEHOLDER: e.g. November – December]` | DAs record harvest for each plot: yield (quintals), total input + labour cost (ETB), and selling price (ETB/quintal); verify timeline view on the plot page. |
| **5. Pilot Review & Next Step** | `[PLACEHOLDER: e.g. December – January]` | Score the 5 success metrics, share anonymized findings with DAs/cooperative, and decide readiness for validated HaFAS/EIAR rules in the next season. |

---

## 4. Five Success Metrics

| # | Metric | How to Measure | Target for Pilot |
|---|---|---|---|
| **1** | **Registration completion rate** | % of started plots that save consent, valid location/area, and at least the 3 field answers without dropping or crashing. | **≥ 85%** of attempted plots (at least 10–15 completed plots) |
| **2** | **Advice & uncertainty understood** | Quick 2-question check with farmers after viewing the screen: (a) Can they state the main point of the snapshot/plan? (b) Do they know the numbers have confidence levels and demo rules are not yet validated? | **≥ 80%** of interviewed farmers answer both clearly |
| **3** | **Harvest records collected** | % of registered pilot plots that have a completed end-of-season harvest entry (quintals, cost ETB, price ETB/quintal). | **≥ 75%** of registered plots |
| **4** | **Agent time per plot** | Median minutes from tapping **Register New Plot** to viewing the **Soil Snapshot** and **Season Plan** on site (including photo compression & voice input). | **≤ 8 minutes** per plot on typical mobile data |
| **5** | **Farmer & DA feedback** | Short 3-question rating at registration and harvest: (1) Ease of use (1–5), (2) Voice clarity in Amharic/Afaan Oromo (1–5), (3) Would you use Soilly next season? (Yes/No + top fix). | **≥ 4.0 / 5** average score and **≥ 80% "Yes"** |

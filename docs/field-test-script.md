# Soilly Pre-Pilot Field Test Script

**Purpose:** Validate speech-to-text (STT) and audio playback (TTS) quality in **Amharic** and **Afaan Oromo**, plus test whether 3 Development Agents (DAs) can register a plot end-to-end in under 10 minutes on mobile before launching the Meher pilot.

---

## Part A: Voice Quality Check (20–30 Real Recordings)

Collect **24–30 short recordings** (12–15 in Amharic, 12–15 in Afaan Oromo) using at least **2–3 native speakers per language** (mix of farmers and DAs, outdoors near a field/road and indoors).

### 1. Recording Setup
1. Open Soilly on a mobile browser (`SPEECH_PROVIDER=addis` when testing live STT/TTS, or note device + connection speed).
2. Switch language (`EN` / `አማ` / `OM`) to match the speaker.
3. Have the speaker speak naturally at normal volume (3–10 seconds per clip).
4. Record the exact spoken phrase (ground truth) alongside the STT transcript returned by Soilly.

### 2. Prompt Bank (Say in Amharic or Afaan Oromo)

Use each speaker for 4–5 prompts from the list below so you cover both **registration answers** and **"Ask Why?" questions**:

**Group 1 — Plot History Prompts (Registration Screen)**
1. **Last crop (tef):** "Last Meher season I planted tef on this plot."
2. **Last crop (wheat):** "Last season I planted wheat here."
3. **Fertilizer / inputs:** "I used NPS at planting and Urea after weeding, plus some compost."
4. **Inputs (none/low):** "Last year I only used a small amount of animal manure, no chemical fertilizer."
5. **Plot problems:** "Water stands in the lower corner after heavy rain and the soil washes away."
6. **Plot problems (weeds/acidity):** "Grass weeds are heavy and yield has been low on the upper slope."

**Group 2 — "Ask Why?" Prompts (Explain Screen)**
7. "Why did you suggest tef instead of wheat for my plot?"
8. "What does low confidence in the soil result mean?"
9. "Can I plant wheat again on the same plot this Meher?"
10. "Why does the plan ask me to add compost or manure?"
11. "Does my soil photo show how much fertilizer I need?" *(Check that Soilly explains photos give visual cues only, never nutrient numbers.)*
12. "What did my past harvest show, and does it change my fertilizer rule automatically?" *(Check that Soilly cites recorded yield/ETB analytics and explains agronomic rules are not auto-changed.)*

---

## Part B: 10-Minute Registration Walkthrough (3 Development Agents)

Run this **individually with 3 DAs** on a mobile phone (360px screen, mobile data). Give minimal instructions and observe where they hesitate; only intervene if stuck for >30 seconds.

### Timed Script (~10-Minute Rehearsal Target per Agent)

> Note: `10 minutes` is a rehearsal pacing target to spot mobile UX friction, not a release guarantee. Include consent, sample-data limitations, offline draft recovery, and escalation handling during DA training.

| Time | Step | What the Agent Does | What to Observe |
|---|---|---|---|
| **0:00–1:00** | **Sign in & Language** | Open Soilly, sign in as DA, switch to Amharic (`አማ`) or Afaan Oromo (`OM`). | Can they find the language toggle and **Register New Plot** button immediately? |
| **1:00–3:00** | **Step 1: Farmer & Consent** | Enter farmer name & kebele/woreda, read the consent aloud to a role-play farmer, check consent (and keep partner org consent unchecked unless explicitly approved). | Is the consent wording clear to read aloud? Any confusion on new vs. existing farmer? |
| **3:00–5:00** | **Step 2: Location & Size** | Tap **Use my location** or drop a pin / draw boundary corners, verify area (ha), or enter manual Lat/Lon fallback. | Does GPS lock, map tapping, or manual Lat/Lon entry feel easy outdoors? Does area in hectares look realistic? |
| **5:00–7:00** | **Step 3: Photo & 3 Answers (Online + Offline)** | Take one soil surface photo (watch compression), record voice or type answers for last crop, inputs, problems, test offline save + reconnect sync once, then tap **Save Plot & Get Soil Snapshot**. | Does photo compression work quickly on mobile? Does offline draft recover cleanly after toggling airplane mode off without duplicates? |
| **7:00–9:00** | **Soil Snapshot & Season Plan** | Check Soil Snapshot values + confidence badges + photo cues; check **Demo guidance, not validated** banner and Season Plan (`tef` / `wheat`). | Do they understand `low`/`medium`/`high` confidence? Do they know sample guidance must **not** be treated as validated prescription advice? |
| **9:00–10:00** | **Ask Why?, Harvest & Escalation** | Tap **Ask Why**, ask 1 question, glance at **Record Harvest** (quintals, ETB, analytics-only note), and explain how to escalate a sync failure or farmer consent withdrawal. | Does explanation + analytics make sense, and can the DA state the Pilot Lead escalation & withdrawal workflow? |

---

## Part C: Simple Scoring Sheet

### 1. Voice STT/TTS Scoring Log (Copy 1 row per recording)

| # | Lang (`am`/`om`) | Environment (`outdoor`/`indoor`) | Prompt # | Ground Truth (What was said) | App STT Transcript | Accuracy (1–3)* | Crop/Input Terms Kept? (`Y/N`) | TTS Playback Clear? (1–3)** | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 1 | | | | | | | | | |
| 2 | | | | | | | | | |

*\*STT Accuracy: **3** = exact or minor spelling diff, meaning 100% preserved; **2** = understandable with small fixes; **1** = unusable / wrong crop or meaning.*  
*\*\*TTS Clarity (if tested): **3** = natural & easy to understand; **2** = robotic but understandable; **1** = hard to follow.*

### 2. Agent Walkthrough & Offline/Escalation Score Sheet

| Agent | Lang Tested | Completed Full Flow? (`Y/N`) | Total Time (min) | Map / Offline Sync Recovery Smooth? (`Y/N`) | Explained Consent, Sample Lock & Escalation? (`Y/N`) | Top 2 Friction Points Observed |
|---|---|---|---|---|---|---|
| DA 1 | | | | | | |
| DA 2 | | | | | | |
| DA 3 | | | | | | |

### 3. Go / Fix Decision Before Launching Pilot
- **STT Ready (Draft Benchmark):** Average STT Accuracy **>= 2.3 / 3** across both languages is a planning draft threshold (confirm final rubric/threshold with reviewers before field scoring), and key terms (`tef`, `wheat`, `NPS`, `Urea`, `compost`) recognized or easily fixed with quick-text chips.
- **Agent Flow Ready:** **Every participating DA** completes consent read-aloud, registration, offline draft recovery, snapshot/plan comprehension, and escalation check cleanly on a real mobile device without unassisted blocks (using ~10 minutes as a rehearsal target).
- **If below target:** Fix UI wording, add quick-tap word/crop chips alongside voice, re-train DAs, or adjust audio prompt guidance before onboarding any pilot farmers.

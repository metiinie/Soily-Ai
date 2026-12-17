# Soilly — Plot-Level Agricultural Decision-Support Agent

## Guiding Product Definition

> **Soilly** is a plot-level decision-support agent for smallholder farmers: it remembers each plot, recommends what to do this season, explains why in the farmer's language, and learns from the harvest.

**Product Development Principle:** **Plot-first. Decision-driven. Explainable. Harvest-informed.**

---

## Core Pillars & Logic Boundaries

1. **Remembers each plot:**
   - Every plot has its own GIS location/boundary, area (ha), soil snapshot (top 20 cm with confidence levels), visual photo cues (never nutrient numbers), field answers, conversation history, and multi-season harvest records.
   - Season planning and "Ask Why?" draw on the plot's recorded history (including the latest recorded harvest crop when evaluating rotation), not just static registration inputs.

2. **Recommends what to do:**
   - Seasonal (`Meher` / `Belg`), crop-specific guidance comes strictly from versioned data files (`backend/data/agronomy_rules.json`) with an explicit `validated` flag and `source_system`.
   - When `validated: false`, Soilly prominently shows `"Demo guidance, not validated"`.

3. **Explains why:**
   - Conversational AI, voice STT/TTS, and quick-question chips operate in **Amharic (Ge'ez)**, **Afaan Oromo (Latin)**, and **English**.
   - Every explanation is grounded strictly in the plot's memory (soil snapshot + confidence, season plan + `rule_id`, and recorded harvest history) and declines out-of-scope questions rather than inventing advice.

4. **Learns from harvest (Analytics & Validated Feedback Only):**
   - Harvest records capture yield (quintals), total cost (ETB), selling price (ETB/quintal), and optional estimated yield.
   - **Critical safety boundary:** Soilly learns from harvest records through **analytics** (yield per hectare, actual vs. estimated yield, net return in ETB, per-crop summaries) and **validated agronomic feedback**. It **never** automatically modifies agronomic rules, thresholds, or fertilizer rates based on a few farmers' results.

---

## Evaluation Checklist for Every Feature & Technical Decision

Before building or changing a feature, check:
- **Plot-first:** Is state scoped to a specific plot (and private by default under farmer/DA ownership + RLS)?
- **Decision-driven:** Does it help the farmer or development agent make a clearer seasonal decision?
- **Explainable:** Can the user see *why* (data source, confidence level, `rule_id`) and hear it in Amharic or Afaan Oromo?
- **Harvest-informed (not auto-mutating):** Does it record or surface harvest analytics cleanly without bypassing validated agronomy?

import { NextResponse } from "next/server";
import { getRulesMetadata } from "@/lib/agronomy/rules-engine";
import { isSupabaseConfigured } from "@/lib/data";
import { createSpeechProvider } from "@/lib/providers";

export async function GET() {
  const speech = createSpeechProvider();
  const rulesMeta = getRulesMetadata();
  return NextResponse.json({
    speechEnabled: speech.isConfigured(),
    speechProvider: speech.name,
    zeroKeyMode: !isSupabaseConfigured(),
    rulesValidated: rulesMeta.validated,
    rulesVersion: rulesMeta.rules_version,
  });
}

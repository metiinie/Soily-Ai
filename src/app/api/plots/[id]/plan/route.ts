import { NextResponse } from "next/server";
import { z } from "zod";
import { generateSeasonPlan } from "@/lib/agronomy/rules-engine";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";

const PlanReqSchema = z.object({
  season: z.enum(["Meher", "Belg"]).default("Meher"),
  year: z.number().int().min(2024).max(2035).default(new Date().getFullYear()),
  language: z.enum(["en", "am", "om"]).default("en"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const repo = getRepository();
  const plot = await repo.getPlot(user.id, id);
  if (!plot) return NextResponse.json({ error: "Plot not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const parsed = PlanReqSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid plan request" }, { status: 400 });
  }

  const snapshot = await repo.getLatestSnapshot(user.id, id);
  const generated = generateSeasonPlan({
    plot,
    snapshot,
    season: parsed.data.season,
    year: parsed.data.year,
    language: parsed.data.language,
  });

  const plan = await repo.savePlan(user.id, {
    plot_id: id,
    season: parsed.data.season,
    year: parsed.data.year,
    crop: generated.crop,
    ranked_options: generated.ranked_options,
    recommendations: generated.recommendations,
    rules_version: generated.rules_version,
    validated: generated.validated,
  });

  return NextResponse.json({ plan }, { status: 201 });
}

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { HarvestCreateSchema } from "@/lib/types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const repo = getRepository();
  const plot = await repo.getPlot(user.id, id);
  if (!plot) return NextResponse.json({ error: "Plot not found" }, { status: 404 });

  const harvests = await repo.listHarvests(user.id, id);
  return NextResponse.json({ harvests });
}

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

  const body = await req.json();
  const parsed = HarvestCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid harvest record" },
      { status: 400 }
    );
  }

  const record = await repo.addHarvest(user.id, {
    plot_id: id,
    season: parsed.data.season,
    year: parsed.data.year,
    crop: parsed.data.crop,
    yield_quintal: parsed.data.yield_quintal,
    total_cost_etb: parsed.data.total_cost_etb,
    price_etb_per_quintal: parsed.data.price_etb_per_quintal,
    estimated_yield_quintal: parsed.data.estimated_yield_quintal ?? null,
  });

  return NextResponse.json({ harvest: record }, { status: 201 });
}

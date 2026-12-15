import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";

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

  const [snapshot, plan, harvests, media, messages] = await Promise.all([
    repo.getLatestSnapshot(user.id, id),
    repo.getLatestPlan(user.id, id),
    repo.listHarvests(user.id, id),
    repo.listPlotMedia(user.id, id),
    repo.listMessages(user.id, id),
  ]);

  return NextResponse.json({ plot, snapshot, plan, harvests, media, messages });
}

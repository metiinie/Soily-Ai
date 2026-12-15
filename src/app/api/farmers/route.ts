import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { CreateFarmerSchema } from "@/lib/types";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const repo = getRepository();
  const farmers = await repo.listFarmers(user.id);
  return NextResponse.json({ farmers });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = CreateFarmerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid farmer details" },
      { status: 400 }
    );
  }

  const repo = getRepository();
  const farmer = await repo.createFarmer(user.id, {
    name: parsed.data.name,
    village_or_woreda: parsed.data.village_or_woreda,
    consent_at: new Date().toISOString(),
  });
  return NextResponse.json({ farmer }, { status: 201 });
}

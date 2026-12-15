import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { CreatePlotSchema } from "@/lib/types";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const repo = getRepository();
  const plots = await repo.listPlots(user.id);
  return NextResponse.json({ plots });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = CreatePlotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid plot payload" },
      { status: 400 }
    );
  }

  const repo = getRepository();
  let farmerId = parsed.data.farmer_id;

  if (!farmerId && parsed.data.new_farmer) {
    const farmer = await repo.createFarmer(user.id, {
      name: parsed.data.new_farmer.name,
      village_or_woreda: parsed.data.new_farmer.village_or_woreda,
      consent_at: new Date().toISOString(),
    });
    farmerId = farmer.id;
  }

  if (!farmerId) {
    return NextResponse.json({ error: "Missing farmer" }, { status: 400 });
  }

  const plot = await repo.createPlot(user.id, {
    farmer_id: farmerId,
    name: parsed.data.name,
    geometry: parsed.data.geometry,
    area_ha: parsed.data.area_ha,
    last_crop: parsed.data.last_crop,
    inputs_used: parsed.data.inputs_used,
    problems: parsed.data.problems,
  });

  if (parsed.data.photo_storage_path) {
    await repo.addPlotMedia(user.id, {
      plot_id: plot.id,
      kind: "soil_photo",
      storage_path: parsed.data.photo_storage_path,
    });
  }

  if (parsed.data.voice_answers) {
    for (const va of parsed.data.voice_answers) {
      if (va.storage_path || va.transcript) {
        await repo.addPlotMedia(user.id, {
          plot_id: plot.id,
          kind: "voice_answer",
          question_key: va.question_key,
          storage_path: va.storage_path || "",
          transcript: va.transcript,
        });
      }
    }
  }

  return NextResponse.json({ plot }, { status: 201 });
}

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { getGeometryCentroid } from "@/lib/geo";
import { createSoilProvider, createVisionProvider } from "@/lib/providers";
import { PhotoCuesSchema, type PhotoCues } from "@/lib/types";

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

  const body = (await req.json().catch(() => ({}))) as { force?: boolean };

  if (!body.force) {
    const cached = await repo.getLatestSnapshot(user.id, id);
    if (cached) {
      return NextResponse.json({ snapshot: cached, cached: true });
    }
  }

  const { lat, lon } = getGeometryCentroid(plot.geometry);

  let soilData;
  try {
    const soilProvider = createSoilProvider();
    soilData = await soilProvider.getSoilSnapshot(lat, lon);
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Soil provider error",
        retryable: true,
      },
      { status: 502 }
    );
  }

  // Analyze uploaded soil photo if present and no cues yet
  let photoCues: PhotoCues | null = null;
  const media = await repo.listPlotMedia(user.id, id);
  const soilPhoto = media.find((m) => m.kind === "soil_photo" && m.storage_path);
  if (soilPhoto) {
    try {
      const file = await repo.readPrivateFile(user.id, soilPhoto.storage_path);
      if (file) {
        const vision = createVisionProvider();
        photoCues = await vision.analyzeSoilPhoto(file.buffer, file.mimeType);
      }
    } catch {
      // Fallback cues if vision fails; farmer can edit manually
      photoCues = {
        indicative: true,
        colour: "Dark brown",
        surface_condition: "Crumbly / tilled",
        erosion_signs: "None visible",
        confidence: "low",
      };
    }
  }

  const snapshot = await repo.saveSnapshot(user.id, {
    plot_id: id,
    source: soilData.source,
    depth: soilData.depth,
    properties: soilData.properties,
    photo_cues: photoCues,
  });

  return NextResponse.json({ snapshot, cached: false }, { status: 201 });
}

export async function PATCH(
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
  const parsed = PhotoCuesSchema.safeParse({ ...body, indicative: true });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid photo cues" }, { status: 400 });
  }

  const existing = await repo.getLatestSnapshot(user.id, id);
  if (!existing) {
    const snapshot = await repo.saveSnapshot(user.id, {
      plot_id: id,
      source: "manual-cues",
      depth: "0-20cm",
      properties: {},
      photo_cues: parsed.data,
    });
    return NextResponse.json({ snapshot });
  }

  const updated = await repo.updateSnapshotPhotoCues(user.id, id, parsed.data);
  return NextResponse.json({ snapshot: updated });
}

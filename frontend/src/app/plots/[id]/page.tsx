"use client";

import { useParams } from "next/navigation";
import { PlotWorkspace } from "@/components/workspace/PlotWorkspace";

export default function PlotDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <PlotWorkspace plotId={id} />;
}

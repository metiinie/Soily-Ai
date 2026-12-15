"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Plus, MapPin, MessageCircleQuestion, Wheat, ArrowRight } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { Plot } from "@/lib/types";

export default function HomePage() {
  const { dict, user } = useApp();
  const router = useRouter();
  const [plots, setPlots] = useState<Plot[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/plots", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { plots: Plot[] };
          if (active) setPlots(data.plots || []);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const greeting =
    user?.role === "agent" ? dict.home.greetingAgent : dict.home.greetingFarmer;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold text-stone-900">{greeting}</h1>
        <span className="rounded-full bg-stone-200 px-2.5 py-1 text-xs font-bold text-stone-700">
          {plots.length}
        </span>
      </div>

      <Link
        href="/plots/new"
        data-testid="register-plot-cta"
        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-800 px-4 py-3.5 text-base font-extrabold text-white shadow-md active:scale-[0.99]"
      >
        <Plus className="h-6 w-6" />
        <span>{dict.home.registerPlot}</span>
      </Link>

      {loading ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
          {dict.app.loading}
        </div>
      ) : plots.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center space-y-2">
          <p className="font-bold text-stone-800">{dict.home.emptyTitle}</p>
          <p className="text-sm text-stone-600">{dict.home.emptyBody}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {plots.map((plot) => (
            <div
              key={plot.id}
              data-testid={`plot-card-${plot.id}`}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-stone-900">{plot.name}</h2>
                  <p className="flex items-center gap-1 text-xs text-stone-600 mt-0.5">
                    <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                    <span>
                      {plot.farmer_name || ""}
                      {plot.village_or_woreda ? ` · ${plot.village_or_woreda}` : ""}
                    </span>
                  </p>
                </div>
                <span className="shrink-0 rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-extrabold text-emerald-900">
                  {plot.area_ha} {dict.home.areaUnit}
                </span>
              </div>

              {plot.last_crop && (
                <p className="text-xs text-stone-600">
                  <span className="font-semibold">{dict.home.lastCropLabel}:</span>{" "}
                  {plot.last_crop}
                </p>
              )}

              <div className="grid grid-cols-3 gap-2 pt-1">
                <Link
                  href={`/plots/${plot.id}`}
                  className="col-span-1 flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-emerald-700 px-2 text-xs font-bold text-white"
                >
                  <span>{dict.home.openPlot}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href={`/plots/${plot.id}/explain`}
                  className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-2 text-xs font-bold text-stone-800"
                >
                  <MessageCircleQuestion className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{dict.home.explainShort}</span>
                </Link>
                <Link
                  href={`/plots/${plot.id}/harvest`}
                  className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-2 text-xs font-bold text-stone-800"
                >
                  <Wheat className="h-3.5 w-3.5 text-amber-700" />
                  <span>{dict.home.harvestShort}</span>
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

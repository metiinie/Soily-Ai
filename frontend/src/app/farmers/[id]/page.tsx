"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Download, User } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { SeasonComparisonCard } from "@/components/SeasonComparisonCard";
import type { Farmer, Plot, SeasonProductionRow } from "@/lib/types";

export default function FarmerReportPage() {
  const { id } = useParams<{ id: string }>();
  const { dict } = useApp();
  const router = useRouter();

  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [comparison, setComparison] = useState<SeasonProductionRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/farmers/${id}/summary`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            farmer: Farmer;
            plots: Plot[];
            season_comparison: SeasonProductionRow[];
          };
          setFarmer(data.farmer);
          setPlots(data.plots || []);
          setComparison(data.season_comparison || []);
        }
      })
      .finally(() => setLoading(false));
  }, [id, router]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Link
            href="/"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#e5dfd0] bg-white text-stone-700 shadow-2xs"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="flex items-center gap-1.5 text-lg font-extrabold tracking-tight text-stone-900">
              <User className="h-4 w-4 text-emerald-700" />
              <span>{farmer?.name || dict.orgs.farmerReportLink}</span>
            </h1>
            <p className="text-xs text-stone-600">{farmer?.village_or_woreda || ""}</p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="soily-card p-6 text-center text-sm text-stone-500">
          {dict.app.loading}
        </div>
      ) : !farmer ? (
        <div className="soily-card p-6 text-center text-sm text-stone-600">
          Farmer record not found or access denied.
        </div>
      ) : (
        <>
          <div className="soily-card flex flex-wrap items-center justify-between gap-2 p-3.5 text-xs">
            <span className="font-extrabold text-stone-800 tabular-nums">
              n = {plots.length} plots ·{" "}
              {Math.round(plots.reduce((a, p) => a + p.area_ha, 0) * 100) / 100} ha
            </span>
            <div className="flex gap-2">
              <a
                href={`/api/farmers/${id}/report.csv`}
                data-testid="export-farmer-csv"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#d6d0c2] bg-[#faf8f3] px-2.5 font-bold text-stone-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{dict.orgs.exportCsv}</span>
              </a>
              <a
                href={`/api/farmers/${id}/report.pdf`}
                data-testid="export-farmer-pdf"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#1a5338] px-2.5 font-bold text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{dict.orgs.exportPdf}</span>
              </a>
            </div>
          </div>

          <SeasonComparisonCard rows={comparison} />
        </>
      )}
    </div>
  );
}

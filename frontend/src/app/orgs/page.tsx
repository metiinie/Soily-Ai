"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Download,
  Lock,
  Plus,
  UserPlus,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { SeasonComparisonCard } from "@/components/SeasonComparisonCard";
import type {
  OrgDashboardResult,
  Organization,
  OrgMemberRole,
  OrgType,
  Plot,
  Season,
} from "@/lib/types";

export default function OrgsPage() {
  const { dict } = useApp();
  const router = useRouter();

  const [orgs, setOrgs] = useState<Array<Organization & { my_role: OrgMemberRole }>>([]);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [dashboard, setDashboard] = useState<OrgDashboardResult | null>(null);
  const [orgPlots, setOrgPlots] = useState<Plot[]>([]);
  const [seasonFilter, setSeasonFilter] = useState<Season | "ALL">("ALL");
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgType, setNewOrgType] = useState<OrgType>("cooperative");
  const [newOrgRegion, setNewOrgRegion] = useState("");

  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<OrgMemberRole>("agent");
  const [memberMsg, setMemberMsg] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (orgId: string, season: Season | "ALL") => {
      if (!orgId) return;
      const res = await fetch(
        `/api/orgs/${orgId}/dashboard?season=${encodeURIComponent(season)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          dashboard: OrgDashboardResult;
          plots: Plot[];
        };
        setDashboard(data.dashboard);
        setOrgPlots(data.plots || []);
      }
    },
    []
  );

  useEffect(() => {
    fetch("/api/orgs", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            organizations: Array<Organization & { my_role: OrgMemberRole }>;
          };
          const list = data.organizations || [];
          setOrgs(list);
          if (list.length > 0) {
            setSelectedOrgId(list[0].id);
            await loadDashboard(list[0].id, "ALL");
          }
        }
      })
      .finally(() => setLoading(false));
  }, [router, loadDashboard]);

  const handleSelectOrg = async (orgId: string) => {
    setSelectedOrgId(orgId);
    await loadDashboard(orgId, seasonFilter);
  };

  const handleSeasonChange = async (s: Season | "ALL") => {
    setSeasonFilter(s);
    if (selectedOrgId) await loadDashboard(selectedOrgId, s);
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    const res = await fetch("/api/orgs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newOrgName.trim(),
        org_type: newOrgType,
        region_or_woreda: newOrgRegion.trim(),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { organization: Organization };
      const next = { ...data.organization, my_role: "admin" as OrgMemberRole };
      setOrgs((prev) => [next, ...prev]);
      setSelectedOrgId(next.id);
      setNewOrgName("");
      setNewOrgRegion("");
      setShowCreate(false);
      await loadDashboard(next.id, seasonFilter);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgId || !memberEmail.trim()) return;
    setMemberMsg(null);
    const res = await fetch(`/api/orgs/${selectedOrgId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: memberEmail.trim(), role: memberRole }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      setMemberEmail("");
      setMemberMsg("Member updated.");
    } else {
      setMemberMsg(data.error || "Could not add member");
    }
  };

  const missing = dict.orgs.missing;
  const maxCropN = Math.max(1, ...(dashboard?.crop_groups.map((g) => g.n) || [1]));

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
          <h1 className="text-lg font-extrabold tracking-tight text-stone-900">
            {dict.orgs.title}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          data-testid="toggle-create-org"
          className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[#1a5338] px-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#123826]"
        >
          <Plus className="h-4 w-4 text-lime-300" />
          <span>{dict.orgs.createOrg}</span>
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreateOrg} className="soily-card p-4 space-y-2.5">
          <input
            type="text"
            required
            value={newOrgName}
            onChange={(e) => setNewOrgName(e.target.value)}
            placeholder={dict.orgs.orgName}
            data-testid="org-name-input"
            className="soily-input w-full min-h-[44px] px-3 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={newOrgType}
              onChange={(e) => setNewOrgType(e.target.value as OrgType)}
              data-testid="org-type-select"
              className="soily-input w-full min-h-[44px] px-2.5 text-sm font-medium"
            >
              <option value="cooperative">Cooperative</option>
              <option value="union">Union</option>
              <option value="ngo">NGO</option>
            </select>
            <input
              type="text"
              value={newOrgRegion}
              onChange={(e) => setNewOrgRegion(e.target.value)}
              placeholder={dict.orgs.region}
              className="soily-input w-full min-h-[44px] px-3 text-sm"
            />
          </div>
          <button
            type="submit"
            data-testid="save-org-btn"
            className="min-h-[44px] w-full rounded-xl bg-[#1a5338] text-xs font-extrabold text-white"
          >
            {dict.app.save}
          </button>
        </form>
      )}

      {loading ? (
        <div className="soily-card p-6 text-center text-sm text-stone-500">
          {dict.app.loading}
        </div>
      ) : orgs.length === 0 ? (
        <div className="soily-card border-dashed p-6 text-center text-xs text-stone-600">
          No organizations yet.
        </div>
      ) : (
        <>
          <div className="soily-card p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Building2 className="h-4.5 w-4.5 text-emerald-700 shrink-0" />
              <select
                value={selectedOrgId}
                onChange={(e) => void handleSelectOrg(e.target.value)}
                data-testid="org-select"
                className="soily-input w-full min-h-[42px] px-2.5 text-sm font-bold"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.org_type} · {o.my_role})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#f2efe5] p-1">
              {(["ALL", "Meher", "Belg"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void handleSeasonChange(s)}
                  data-testid={`org-season-${s}`}
                  className={`min-h-[36px] rounded-lg text-xs font-extrabold transition ${
                    seasonFilter === s
                      ? "bg-[#1a5338] text-white shadow-xs"
                      : "text-stone-700 hover:bg-white/60"
                  }`}
                >
                  {s === "ALL" ? "All seasons" : s}
                </button>
              ))}
            </div>
          </div>

          {dashboard && (
            <>
              {dashboard.my_role === "member" && (
                <div
                  data-testid="member-only-notice"
                  className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-950"
                >
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>{dict.orgs.memberOnlyNotice}</span>
                </div>
              )}

              {/* Overview KPIs */}
              <section data-testid="org-overview-card" className="soily-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-stone-900">
                    {dict.orgs.overviewTitle} (n = {dashboard.overview.n} plots)
                  </h2>
                  <div className="flex gap-2">
                    <a
                      href={`/api/orgs/${selectedOrgId}/report.csv?season=${seasonFilter}`}
                      data-testid="export-org-csv"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#d6d0c2] bg-[#faf8f3] px-2.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{dict.orgs.exportCsv}</span>
                    </a>
                    <a
                      href={`/api/orgs/${selectedOrgId}/report.pdf?season=${seasonFilter}`}
                      data-testid="export-org-pdf"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#1a5338] px-2.5 text-xs font-bold text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{dict.orgs.exportPdf}</span>
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="soily-card-subtle p-3">
                    <p className="text-[11px] font-semibold text-stone-500">Plots & Area</p>
                    <p className="mt-0.5 font-extrabold text-stone-900 tabular-nums">
                      n = {dashboard.overview.n} · {dashboard.overview.total_area_ha} ha
                    </p>
                  </div>
                  <div className="soily-card-subtle p-3">
                    <p className="text-[11px] font-semibold text-stone-500">
                      {dict.orgs.completionRate}
                    </p>
                    <p className="mt-0.5 font-extrabold text-[#123826] tabular-nums">
                      {dashboard.overview.harvest_completion_rate_pct !== null
                        ? `${dashboard.overview.harvest_completion_rate_pct}% (${dashboard.overview.n_harvested_plots}/${dashboard.overview.n})`
                        : missing}
                    </p>
                  </div>
                  <div className="soily-card-subtle p-3">
                    <p className="text-[11px] font-semibold text-stone-500">
                      {dict.orgs.estVsActual}
                    </p>
                    <p className="mt-0.5 font-extrabold text-stone-900 tabular-nums">
                      {dashboard.overview.avg_estimated_q_per_ha !== null
                        ? `${dashboard.overview.avg_estimated_q_per_ha} vs ${dashboard.overview.avg_actual_with_est_q_per_ha ?? missing} q/ha (n=${dashboard.overview.n_with_estimates})`
                        : missing}
                    </p>
                  </div>
                  <div className="soily-card-subtle p-3">
                    <p className="text-[11px] font-semibold text-stone-500">
                      {dict.orgs.costPerQ} / {dict.orgs.revPerQ}
                    </p>
                    <p className="mt-0.5 font-extrabold text-stone-900 tabular-nums">
                      {dashboard.overview.cost_per_quintal_etb !== null
                        ? `${dashboard.overview.cost_per_quintal_etb} ETB`
                        : missing}{" "}
                      /{" "}
                      {dashboard.overview.revenue_per_quintal_etb !== null
                        ? `${dashboard.overview.revenue_per_quintal_etb} ETB`
                        : missing}
                    </p>
                  </div>
                </div>
              </section>

              {/* Crop Groups Chart (n >= 5 enforced) */}
              <section data-testid="org-crop-chart" className="soily-card p-4 space-y-3">
                <h2 className="text-sm font-extrabold text-stone-900">
                  {dict.orgs.cropChartTitle}
                </h2>
                {dashboard.crop_groups.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    No crop groups have at least {dashboard.min_group_size} plots yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {dashboard.crop_groups.map((g) => (
                      <div
                        key={g.crop}
                        data-testid={`crop-group-${g.crop}`}
                        className="soily-card-subtle p-3 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between font-extrabold text-stone-900">
                          <span>
                            {g.crop.toUpperCase()} (n = {g.n} plots)
                          </span>
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-950 tabular-nums">
                            {g.avg_yield_q_per_ha !== null
                              ? `${g.avg_yield_q_per_ha} q/ha`
                              : missing}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-600"
                            style={{ width: `${Math.round((g.n / maxCropN) * 100)}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-stone-700 tabular-nums">
                          Area: {g.total_area_ha} ha · Completion: {g.harvest_completion_rate_pct}% ·{" "}
                          {dict.orgs.estVsActual}:{" "}
                          {g.avg_estimated_q_per_ha !== null
                            ? `${g.avg_estimated_q_per_ha} vs ${g.avg_actual_with_est_q_per_ha ?? missing} q/ha`
                            : missing}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
                {dashboard.hidden_small_groups_count > 0 && (
                  <p
                    data-testid="hidden-small-groups-note"
                    className="text-[11px] font-semibold text-amber-900"
                  >
                    {dashboard.hidden_small_groups_count} {dict.orgs.hiddenSmallGroups}
                  </p>
                )}
              </section>

              <SeasonComparisonCard
                rows={dashboard.production_history}
                title={dict.orgs.historyChartTitle}
              />

              {dashboard.my_role === "admin" && (
                <section className="soily-card p-4 space-y-2.5">
                  <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-stone-900">
                    <UserPlus className="h-4 w-4 text-emerald-700" />
                    <span>{dict.orgs.addMember}</span>
                  </h2>
                  <form onSubmit={handleAddMember} className="flex gap-2">
                    <input
                      type="email"
                      required
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      placeholder={dict.orgs.memberEmail}
                      className="soily-input flex-1 min-h-[42px] px-3 text-xs"
                    />
                    <select
                      value={memberRole}
                      onChange={(e) => setMemberRole(e.target.value as OrgMemberRole)}
                      className="soily-input min-h-[42px] px-2 text-xs font-bold"
                    >
                      <option value="agent">Agent</option>
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                    <button
                      type="submit"
                      className="min-h-[42px] rounded-xl bg-[#1a5338] px-3 text-xs font-bold text-white"
                    >
                      {dict.app.save}
                    </button>
                  </form>
                  {memberMsg && <p className="text-xs font-semibold text-emerald-800">{memberMsg}</p>}
                </section>
              )}

              {orgPlots.length > 0 && (
                <section className="soily-card p-4 space-y-2.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-stone-500">
                    Plots (n = {orgPlots.length})
                  </h2>
                  <div className="space-y-1.5">
                    {orgPlots.map((p) => (
                      <div
                        key={p.id}
                        className="soily-card-subtle flex items-center justify-between px-3 py-2.5 text-xs"
                      >
                        <span>
                          <span className="font-extrabold text-stone-900">{p.name}</span> ·{" "}
                          {p.farmer_name} ({p.area_ha} ha)
                        </span>
                        <Link
                          href={`/farmers/${p.farmer_id}`}
                          className="font-extrabold text-[#1a5338] underline"
                        >
                          {dict.orgs.farmerReportLink}
                        </Link>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

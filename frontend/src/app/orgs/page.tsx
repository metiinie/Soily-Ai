"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Building2, Download, Plus, Users } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import type { OrgDashboardResult, Organization, OrgMemberRole, OrgType } from "@/lib/types";

export default function OrgsPage() {
  const { dict } = useApp();
  const router = useRouter();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [dashboard, setDashboard] = useState<OrgDashboardResult | null>(null);
  const [seasonFilter, setSeasonFilter] = useState<"ALL" | "Meher" | "Belg">("ALL");

  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgType, setNewOrgType] = useState<OrgType>("cooperative");
  const [newOrgRegion, setNewOrgRegion] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrgMemberRole>("agent");
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const loadDashboard = useCallback(async (orgId: string, season: string) => {
    if (!orgId) return;
    const res = await fetch(
      `/api/orgs/${orgId}/dashboard?season=${encodeURIComponent(season)}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const data = (await res.json()) as { dashboard: OrgDashboardResult };
      setDashboard(data.dashboard);
    }
  }, []);

  useEffect(() => {
    fetch("/api/orgs", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.status === 403) {
          router.replace("/partner");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { organizations: Organization[] };
          const list = data.organizations || [];
          setOrgs(list);
          if (list[0]) setSelectedOrgId(list[0].id);
        }
      })
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    if (selectedOrgId) void loadDashboard(selectedOrgId, seasonFilter);
  }, [selectedOrgId, seasonFilter, loadDashboard]);

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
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
      setOrgs((prev) => [...prev, data.organization]);
      setSelectedOrgId(data.organization.id);
      setNewOrgName("");
      setNewOrgRegion("");
      setShowCreate(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteFeedback(null);
    if (!selectedOrgId || !inviteEmail.trim()) return;
    const res = await fetch(`/api/orgs/${selectedOrgId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) {
      setInviteEmail("");
      setInviteFeedback("Member added.");
    } else {
      setInviteFeedback(data.error || "Could not add member.");
    }
  };

  return (
    <WorkspaceShell title={dict.orgs.title}>
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-[28px] sm:text-[32px] font-normal tracking-tight text-[var(--text-primary)]">
              {dict.orgs.title}
            </h1>
            <p className="text-[14px] text-[var(--text-secondary)]">
              Consented cooperative, union & NGO performance analytics.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="btn-outline inline-flex min-h-[42px] items-center gap-2 px-4 text-[13.5px]"
          >
            <Plus className="h-4 w-4" />
            <span>{dict.orgs.createOrg}</span>
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreateOrg} className="surface-panel p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 text-[13.5px]">
            <input
              required
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder={dict.orgs.orgName}
              className="input-minimal h-11 px-3.5 sm:col-span-2"
            />
            <select
              value={newOrgType}
              onChange={(e) => setNewOrgType(e.target.value as OrgType)}
              className="input-minimal h-11 px-3.5"
            >
              <option value="cooperative">Cooperative</option>
              <option value="union">Union</option>
              <option value="ngo">NGO</option>
            </select>
            <input
              value={newOrgRegion}
              onChange={(e) => setNewOrgRegion(e.target.value)}
              placeholder={dict.orgs.region}
              className="input-minimal h-11 px-3.5"
            />
            <button type="submit" className="btn-primary h-11 px-4">
              {dict.app.save}
            </button>
          </form>
        )}

        {orgs.length === 0 ? (
          <div className="surface-panel p-10 text-center space-y-2">
            <Building2 className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
            <p className="text-[15px] font-medium text-[var(--text-primary)]">No organizations yet</p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Create a cooperative, union, or NGO above to view consented analytics.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {orgs.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setSelectedOrgId(o.id)}
                  className="min-h-[38px] rounded-full px-4 text-[13px] font-medium transition"
                  style={
                    selectedOrgId === o.id
                      ? { backgroundColor: "var(--accent)", color: "var(--accent-fg)" }
                      : { backgroundColor: "var(--bg-subtle)", color: "var(--text-secondary)" }
                  }
                >
                  {o.name}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full p-0.5 text-[12.5px]" style={{ backgroundColor: "var(--bg-subtle)" }}>
                {(["ALL", "Meher", "Belg"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSeasonFilter(s)}
                    className="rounded-full px-3.5 py-1.5 font-medium transition"
                    style={
                      seasonFilter === s
                        ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                        : { color: "var(--text-secondary)" }
                    }
                  >
                    {s}
                  </button>
                ))}
              </div>
              {selectedOrgId && (
                <>
                  <a
                    href={`/api/orgs/${selectedOrgId}/report.csv?season=${seasonFilter}`}
                    className="btn-outline inline-flex min-h-[38px] items-center gap-1.5 px-3.5 text-[12.5px]"
                  >
                    <Download className="h-3.5 w-3.5" /> {dict.orgs.exportCsv}
                  </a>
                  <a
                    href={`/api/orgs/${selectedOrgId}/report.pdf?season=${seasonFilter}`}
                    className="btn-outline inline-flex min-h-[38px] items-center gap-1.5 px-3.5 text-[12.5px]"
                  >
                    <Download className="h-3.5 w-3.5" /> {dict.orgs.exportPdf}
                  </a>
                </>
              )}
            </div>
          </div>
        )}

        {dashboard && (
          <div className="space-y-6">
            {dashboard.my_role === "member" && (
              <div
                className="rounded-2xl px-4 py-3 text-[13px]"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                {dict.orgs.memberOnlyNotice}
              </div>
            )}

            {/* Primary KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="surface-panel p-5">
                <p className="text-[12px] text-[var(--text-muted)]">Consented Plots (n)</p>
                <p className="mt-1 text-[28px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {dashboard.overview.n}
                </p>
                <p className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                  {dashboard.overview.total_area_ha} ha total
                </p>
              </div>
              <div className="surface-panel p-5">
                <p className="text-[12px] text-[var(--text-muted)]">{dict.orgs.completionRate}</p>
                <p className="mt-1 text-[28px] font-semibold text-[var(--accent)] tabular-nums">
                  {dashboard.overview.harvest_completion_rate_pct !== null
                    ? `${dashboard.overview.harvest_completion_rate_pct}%`
                    : dict.orgs.missing}
                </p>
                <p className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                  {dashboard.overview.n_harvested_plots}/{dashboard.overview.n} plots harvested
                </p>
              </div>
              <div className="surface-panel p-5">
                <p className="text-[12px] text-[var(--text-muted)]">Total Yield & Est vs Actual</p>
                <p className="mt-1 text-[28px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {dashboard.overview.total_yield_q !== null
                    ? `${dashboard.overview.total_yield_q} q`
                    : dict.orgs.missing}
                </p>
                <p className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                  {dashboard.overview.n_with_estimates > 0
                    ? `Est ${dashboard.overview.avg_estimated_q_per_ha} vs ${dashboard.overview.avg_actual_with_est_q_per_ha} q/ha (n=${dashboard.overview.n_with_estimates})`
                    : "No estimate comparisons yet"}
                </p>
              </div>
              <div className="surface-panel p-5">
                <p className="text-[12px] text-[var(--text-muted)]">Unit Economics (ETB)</p>
                <p className="mt-1 text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {dict.orgs.costPerQ}:{" "}
                  {dashboard.overview.cost_per_quintal_etb !== null
                    ? `${dashboard.overview.cost_per_quintal_etb.toLocaleString()} ETB`
                    : "—"}
                </p>
                <p className="mt-1 text-[14px] font-medium text-[var(--accent)] tabular-nums">
                  {dict.orgs.revPerQ}:{" "}
                  {dashboard.overview.revenue_per_quintal_etb !== null
                    ? `${dashboard.overview.revenue_per_quintal_etb.toLocaleString()} ETB`
                    : "—"}
                </p>
              </div>
            </div>

            {/* Crop Breakdown Table */}
            <section className="surface-panel p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {dict.orgs.cropChartTitle}
                </h2>
                {dashboard.hidden_small_groups_count > 0 && (
                  <span className="text-[12px] text-[var(--text-muted)]">
                    {dashboard.hidden_small_groups_count} {dict.orgs.hiddenSmallGroups}
                  </span>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13.5px] tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[12px] text-[var(--text-muted)]">
                      <th className="py-2.5 pr-3 font-medium">Crop</th>
                      <th className="py-2.5 px-2 font-medium text-right">n</th>
                      <th className="py-2.5 px-2 font-medium text-right">Area (ha)</th>
                      <th className="py-2.5 px-2 font-medium text-right">Avg q/ha</th>
                      <th className="py-2.5 px-2 font-medium text-right">{dict.orgs.costPerQ}</th>
                      <th className="py-2.5 pl-2 font-medium text-right">{dict.orgs.revPerQ}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {dashboard.crop_groups.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-[var(--text-muted)]">
                          No crop groups meet the minimum privacy threshold (n ≥ {dashboard.min_group_size}).
                        </td>
                      </tr>
                    ) : (
                      dashboard.crop_groups.map((g) => (
                        <tr key={g.crop}>
                          <td className="py-3 pr-3 font-medium capitalize text-[var(--text-primary)]">{g.crop}</td>
                          <td className="py-3 px-2 text-right">{g.n}</td>
                          <td className="py-3 px-2 text-right">{g.total_area_ha}</td>
                          <td className="py-3 px-2 text-right">{g.avg_yield_q_per_ha ?? "—"}</td>
                          <td className="py-3 px-2 text-right">
                            {g.cost_per_quintal_etb !== null ? g.cost_per_quintal_etb.toLocaleString() : "—"}
                          </td>
                          <td className="py-3 pl-2 text-right font-semibold text-[var(--accent)]">
                            {g.revenue_per_quintal_etb !== null ? g.revenue_per_quintal_etb.toLocaleString() : "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Production History (Season over Season) */}
            {dashboard.production_history.length > 0 && (
              <section className="surface-panel p-5 space-y-3">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {dict.orgs.historyChartTitle}
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13.5px] tabular-nums">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[12px] text-[var(--text-muted)]">
                        <th className="py-2.5 pr-3 font-medium">Season</th>
                        <th className="py-2.5 px-2 font-medium text-right">Harvested (n)</th>
                        <th className="py-2.5 px-2 font-medium text-right">Yield (q)</th>
                        <th className="py-2.5 px-2 font-medium text-right">Avg q/ha</th>
                        <th className="py-2.5 pl-2 font-medium text-right">Net ETB</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {dashboard.production_history.map((row) => (
                        <tr key={`${row.year}-${row.season}`}>
                          <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                            {row.year} {row.season}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {row.n_harvested_plots}/{row.n} ({row.harvest_completion_rate_pct}%)
                          </td>
                          <td className="py-2.5 px-2 text-right">{row.total_yield_q ?? "—"}</td>
                          <td className="py-2.5 px-2 text-right">{row.avg_yield_q_per_ha ?? "—"}</td>
                          <td className="py-2.5 pl-2 text-right font-semibold text-[var(--accent)]">
                            {row.net_return_etb !== null ? row.net_return_etb.toLocaleString() : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Admin Member Management */}
            {dashboard.my_role === "admin" && (
              <form onSubmit={handleInvite} className="surface-panel p-5 space-y-3 text-[13.5px]">
                <h3 className="inline-flex items-center gap-2 text-[15px] font-semibold text-[var(--text-primary)]">
                  <Users className="h-4 w-4 text-[var(--accent)]" />
                  <span>{dict.orgs.addMember}</span>
                </h3>
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder={dict.orgs.memberEmail}
                    className="input-minimal flex-1 min-w-[220px] h-10 px-3.5"
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as OrgMemberRole)}
                    className="input-minimal h-10 px-3"
                  >
                    <option value="agent">Agent</option>
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button type="submit" className="btn-primary h-10 px-5">
                    {dict.orgs.addMember}
                  </button>
                </div>
                {inviteFeedback && (
                  <p className="text-[12.5px] text-[var(--text-secondary)]">{inviteFeedback}</p>
                )}
              </form>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

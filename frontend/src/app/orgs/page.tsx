"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Download, Plus } from "lucide-react";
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
    if (!selectedOrgId || !inviteEmail.trim()) return;
    const res = await fetch(`/api/orgs/${selectedOrgId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
    });
    if (res.ok) setInviteEmail("");
  };

  return (
    <WorkspaceShell title={dict.orgs.title}>
      <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-[28px] font-normal tracking-tight text-[var(--text-primary)]">{dict.orgs.title}</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">Consented cooperative, union & NGO performance analytics.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[12px]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New org</span>
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreateOrg} className="surface-panel p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-[13px]">
            <input
              required
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="Organization name"
              className="input-minimal h-9 px-3 sm:col-span-2"
            />
            <select
              value={newOrgType}
              onChange={(e) => setNewOrgType(e.target.value as OrgType)}
              className="input-minimal h-9 px-3"
            >
              <option value="cooperative">Cooperative</option>
              <option value="union">Union</option>
              <option value="ngo">NGO</option>
            </select>
            <button type="submit" className="btn-primary h-9 px-4">Create</button>
          </form>
        )}

        {orgs.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {orgs.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setSelectedOrgId(o.id)}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                    selectedOrgId === o.id
                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-active)]"
                  }`}
                >
                  {o.name}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 text-[12px]">
                {(["ALL", "Meher", "Belg"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSeasonFilter(s)}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      seasonFilter === s ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {selectedOrgId && (
                <>
                  <a
                    href={`/api/orgs/${selectedOrgId}/report.csv?season=${seasonFilter}`}
                    className="btn-outline inline-flex h-8 items-center gap-1 px-2.5 text-[12px]"
                  >
                    <Download className="h-3 w-3" /> CSV
                  </a>
                  <a
                    href={`/api/orgs/${selectedOrgId}/report.pdf?season=${seasonFilter}`}
                    className="btn-outline inline-flex h-8 items-center gap-1 px-2.5 text-[12px]"
                  >
                    <Download className="h-3 w-3" /> PDF
                  </a>
                </>
              )}
            </div>
          </div>
        )}

        {dashboard && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
              <div className="surface-panel p-4">
                <p className="text-[11px] text-[var(--text-muted)]">Plots (n)</p>
                <p className="mt-1 text-[22px] font-semibold text-[var(--text-primary)] tabular-nums">{dashboard.overview.n}</p>
              </div>
              <div className="surface-panel p-4">
                <p className="text-[11px] text-[var(--text-muted)]">Total Area</p>
                <p className="mt-1 text-[22px] font-semibold text-[var(--text-primary)] tabular-nums">{dashboard.overview.total_area_ha} ha</p>
              </div>
              <div className="surface-panel p-4">
                <p className="text-[11px] text-[var(--text-muted)]">Harvest Completion</p>
                <p className="mt-1 text-[22px] font-semibold text-[var(--accent)] tabular-nums">
                  {dashboard.overview.harvest_completion_rate_pct !== null ? `${dashboard.overview.harvest_completion_rate_pct}%` : "—"}
                </p>
              </div>
              <div className="surface-panel p-4">
                <p className="text-[11px] text-[var(--text-muted)]">Total Yield</p>
                <p className="mt-1 text-[22px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {dashboard.overview.total_yield_q !== null ? `${dashboard.overview.total_yield_q} q` : "—"}
                </p>
              </div>
            </div>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Crop performance (min group n={dashboard.min_group_size})
                </h2>
                {dashboard.hidden_small_groups_count > 0 && (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {dashboard.hidden_small_groups_count} small group(s) hidden for privacy
                  </span>
                )}
              </div>
              <div className="surface-panel overflow-x-auto px-4">
                <table className="w-full text-left text-[13px] tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                      <th className="py-2.5 pr-3 font-medium">Crop</th>
                      <th className="py-2.5 px-2 font-medium text-right">n</th>
                      <th className="py-2.5 px-2 font-medium text-right">Avg q/ha</th>
                      <th className="py-2.5 px-2 font-medium text-right">Cost/q</th>
                      <th className="py-2.5 pl-2 font-medium text-right">Rev/q</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {dashboard.crop_groups.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-[var(--text-muted)]">
                          No crop groups meet the minimum privacy threshold (n ≥ {dashboard.min_group_size}).
                        </td>
                      </tr>
                    ) : (
                      dashboard.crop_groups.map((g) => (
                        <tr key={g.crop}>
                          <td className="py-2.5 pr-3 font-medium capitalize text-[var(--text-primary)]">{g.crop}</td>
                          <td className="py-2.5 px-2 text-right">{g.n}</td>
                          <td className="py-2.5 px-2 text-right">{g.avg_yield_q_per_ha ?? "—"}</td>
                          <td className="py-2.5 px-2 text-right">{g.cost_per_quintal_etb ?? "—"}</td>
                          <td className="py-2.5 pl-2 text-right text-[var(--accent)]">{g.revenue_per_quintal_etb ?? "—"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {dashboard.my_role === "admin" && (
              <form onSubmit={handleInvite} className="surface-panel p-4 flex flex-wrap items-center gap-2 text-[13px]">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Invite member by email"
                  className="input-minimal flex-1 min-w-[200px] h-9 px-3"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as OrgMemberRole)}
                  className="input-minimal h-9 px-3"
                >
                  <option value="agent">Agent</option>
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
                <button type="submit" className="btn-primary h-9 px-4">Add member</button>
              </form>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

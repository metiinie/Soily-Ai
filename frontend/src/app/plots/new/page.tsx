"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Camera, Check, CloudOff } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { VoiceOrTextInput } from "@/components/ui/VoiceOrTextInput";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import { compressImageFile } from "@/lib/image-compress";
import {
  blobToDataUrl,
  clearActiveDraftId,
  enqueueRegistrationDraft,
  getOrCreateActiveDraftId,
  isAmbiguousGatewayStatus,
  isLikelyNetworkError,
  OFFLINE_PHOTO_RETENTION_DAYS,
} from "@/lib/offline-sync";
import type { Farmer, Organization, OrgMemberRole, PlotGeometry } from "@/lib/types";

const PlotMap = dynamic(() => import("@/components/PlotMap"), { ssr: false });

export default function NewPlotPage() {
  const { user, dict } = useApp();
  const router = useRouter();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [farmerMode, setFarmerMode] = useState<"existing" | "new">("new");
  const farmerModeManualRef = useRef(false);
  const [selectedFarmerId, setSelectedFarmerId] = useState("");
  const [farmerName, setFarmerName] = useState("");
  const [village, setVillage] = useState("");
  const [consent, setConsent] = useState(false);
  const [orgs, setOrgs] = useState<Array<Organization & { my_role: OrgMemberRole }>>([]);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [orgConsent, setOrgConsent] = useState(false);

  const [plotName, setPlotName] = useState("");
  const [geometry, setGeometry] = useState<PlotGeometry>({
    type: "Point",
    coordinates: [38.9833, 8.75],
  });
  const [areaHa, setAreaHa] = useState("0.5");

  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [localPhotoConsent, setLocalPhotoConsent] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [photoMeta, setPhotoMeta] = useState<string>("");

  const [lastCrop, setLastCrop] = useState("");
  const [inputsUsed, setInputsUsed] = useState("");
  const [problems, setProblems] = useState("");
  const [voiceAnswers, setVoiceAnswers] = useState<
    Array<{
      question_key: "last_crop" | "inputs_used" | "problems";
      storage_path?: string;
      transcript?: string;
    }>
  >([]);

  const [submitting, setSubmitting] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/farmers", { cache: "no-store" })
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
          const data = (await res.json()) as { farmers: Farmer[] };
          const list = data.farmers || [];
          setFarmers(list);
          if (list.length > 0) {
            setSelectedFarmerId((prev) => prev || list[0].id);
            if (!farmerModeManualRef.current && user?.role !== "agent") {
              setFarmerMode("existing");
            }
          }
        }
      })
      .catch(() => {});

    fetch("/api/orgs", { cache: "no-store" })
      .then(async (res) => {
        if (res.ok) {
          const data = (await res.json()) as {
            organizations?: Array<Organization & { my_role: OrgMemberRole }>;
          };
          setOrgs((data.organizations || []).filter((o) => o.my_role !== "member"));
        }
      })
      .catch(() => {});
  }, [router, user?.role]);

  const handlePhotoChange = async (file: File | null) => {
    if (!file) return;
    setCompressing(true);
    try {
      const result = await compressImageFile(file);
      setPhotoBlob(result.blob);
      setPhotoPreviewUrl(URL.createObjectURL(result.blob));
      setPhotoMeta(`${result.compressedKb} KB · ${result.width}×${result.height}`);
    } finally {
      setCompressing(false);
    }
  };

  const recordVoiceAnswer = (
    question_key: "last_crop" | "inputs_used" | "problems",
    storage_path: string,
    transcript: string
  ) => {
    setVoiceAnswers((prev) => [
      ...prev.filter((x) => x.question_key !== question_key),
      { question_key, storage_path, transcript },
    ]);
  };

  const canGoStep2 =
    farmerMode === "existing"
      ? Boolean(selectedFarmerId)
      : farmerName.trim().length >= 2 && village.trim().length >= 2 && consent;

  const canGoStep3 = plotName.trim().length >= 2 && Number(areaHa) > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!canGoStep2) {
      setStep(1);
      setError(dict.register.consentRequired);
      return;
    }
    if (!canGoStep3) {
      setStep(2);
      setError("Enter a plot name and size.");
      return;
    }

    const clientDraftId = getOrCreateActiveDraftId("plot_registration");
    const basePayload = {
      client_draft_id: clientDraftId,
      ...(farmerMode === "existing"
        ? { farmer_id: selectedFarmerId }
        : {
            new_farmer: {
              name: farmerName.trim(),
              village_or_woreda: village.trim(),
              consent: true as const,
              consent_version: "pilot-v1",
              consent_purpose: "plot_advisory_and_record_keeping",
              ...(selectedOrgId
                ? { org_id: selectedOrgId, org_consent: orgConsent }
                : {}),
            },
          }),
      name: plotName.trim(),
      geometry,
      area_ha: Number(areaHa) || 0.5,
      last_crop: lastCrop.trim(),
      inputs_used: inputsUsed.trim(),
      problems: problems.trim(),
      voice_answers: voiceAnswers,
      local_photo_consent: localPhotoConsent,
    };

    const saveAsOfflineDraft = async (opts?: {
      status?: "pending" | "failed";
      lastError?: string;
    }) => {
      try {
        const photoDataUrl =
          photoBlob && localPhotoConsent ? await blobToDataUrl(photoBlob) : undefined;
        await enqueueRegistrationDraft(
          {
            ...basePayload,
            ...(photoBlob && !localPhotoConsent ? { photo_omitted_consent: true } : {}),
            photo_data_url: photoDataUrl,
          },
          opts ? { initialStatus: opts.status, lastError: opts.lastError } : undefined
        );
        clearActiveDraftId("plot_registration");
        setSavedOffline(true);
      } catch (storageErr) {
        setError(
          storageErr instanceof Error
            ? storageErr.message
            : "Could not save draft to device storage — free browser space or retry online."
        );
      }
    };

    setSubmitting(true);
    try {
      let photoStoragePath: string | undefined;
      if (photoBlob) {
        const form = new FormData();
        form.append("file", photoBlob, "soil-photo.jpg");
        const upRes = await fetch("/api/media/upload", {
          method: "POST",
          headers: { "x-idempotency-key": `media:${clientDraftId}` },
          body: form,
        });
        if (upRes.ok) {
          const up = (await upRes.json()) as { storage_path: string };
          photoStoragePath = up.storage_path;
        } else if (isAmbiguousGatewayStatus(upRes.status)) {
          await saveAsOfflineDraft({
            status: "failed",
            lastError: `Upload gateway error (${upRes.status}) — retry queued`,
          });
          return;
        }
      }

      const res = await fetch("/api/plots", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": clientDraftId,
        },
        body: JSON.stringify({
          ...basePayload,
          ...(photoStoragePath ? { photo_storage_path: photoStoragePath } : {}),
        }),
      });
      if (isAmbiguousGatewayStatus(res.status)) {
        await saveAsOfflineDraft({
          status: "failed",
          lastError: `Gateway timeout/error (${res.status}) — saved for safe retry`,
        });
        return;
      }
      const data = (await res.json()) as { plot?: { id: string }; error?: string };
      if (!res.ok || !data.plot) {
        setError(data.error || "Could not register plot.");
        return;
      }

      clearActiveDraftId("plot_registration");
      window.dispatchEvent(new CustomEvent("soily-plots-changed"));
      router.push(`/plots/${data.plot.id}`);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await saveAsOfflineDraft();
      } else {
        setError("Network error while saving plot. Your draft ID is preserved if you retry.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const roleBanner =
    user?.role === "agent" ? dict.register.roleAgentBanner : dict.register.roleFarmerBanner;

  return (
    <WorkspaceShell title={dict.register.title} subtitle={roleBanner}>
      <div className="mx-auto w-full max-w-2xl px-4 py-8 space-y-6 animate-fade-up">
        {savedOffline ? (
          <div className="surface-panel p-8 text-center space-y-4">
            <CloudOff className="mx-auto h-8 w-8 text-[var(--warn)]" />
            <h2 className="text-[18px] font-medium text-[var(--text-primary)]">{dict.app.savedOfflineBanner}</h2>
            <button type="button" onClick={() => router.push("/")} className="btn-primary h-10 px-5 text-[13px]">
              Back to workspace
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Step indicator */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                <span data-testid="register-role-banner" className="font-medium text-[var(--accent)]">
                  {roleBanner}
                </span>
                <span className="tabular-nums">Step {step} of 3</span>
              </div>
              <div className="flex gap-1.5">
                {[1, 2, 3].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStep(s as 1 | 2 | 3)}
                    className={`h-1 flex-1 rounded-full transition ${
                      s <= step ? "bg-[var(--accent)]" : "bg-black/[0.08]"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Step 1: Farmer & Consent */}
            {step === 1 && (
              <div className="surface-panel p-6 space-y-5">
                <div>
                  <h2 className="font-display text-[24px] font-normal text-[var(--text-primary)]">{dict.register.step1}</h2>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                    Records are private by default and strictly tied to farmer consent.
                  </p>
                </div>

                {farmers.length > 0 && (
                  <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 text-[12px]">
                    <button
                      type="button"
                      data-testid="farmer-mode-existing"
                      onClick={() => {
                        farmerModeManualRef.current = true;
                        setFarmerMode("existing");
                      }}
                      className={`rounded-md px-3 py-1.5 font-medium transition ${
                        farmerMode === "existing" ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {dict.register.farmerModeExisting}
                    </button>
                    <button
                      type="button"
                      data-testid="farmer-mode-new"
                      onClick={() => {
                        farmerModeManualRef.current = true;
                        setFarmerMode("new");
                      }}
                      className={`rounded-md px-3 py-1.5 font-medium transition ${
                        farmerMode === "new" ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {dict.register.farmerModeNew}
                    </button>
                  </div>
                )}

                {farmerMode === "existing" && farmers.length > 0 ? (
                  <div className="space-y-1.5">
                    <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                      {dict.register.selectFarmer}
                    </label>
                    <select
                      value={selectedFarmerId}
                      onChange={(e) => setSelectedFarmerId(e.target.value)}
                      className="input-minimal w-full h-11 px-3 text-sm"
                    >
                      {farmers.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} — {f.village_or_woreda}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="space-y-1">
                      <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                        {dict.register.farmerName}
                      </label>
                      <input
                        value={farmerName}
                        onChange={(e) => setFarmerName(e.target.value)}
                        data-testid="farmer-name-input"
                        placeholder="e.g. Tadesse Kebede"
                        className="input-minimal w-full h-11 px-3.5 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                        {dict.register.villageOrWoreda}
                      </label>
                      <input
                        value={village}
                        onChange={(e) => setVillage(e.target.value)}
                        data-testid="village-input"
                        placeholder="e.g. Lume Woreda"
                        className="input-minimal w-full h-11 px-3.5 text-sm"
                      />
                    </div>
                    <label className="flex items-start gap-2.5 rounded-xl bg-[var(--bg-subtle)] p-3.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                        data-testid="consent-checkbox"
                        className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                      />
                      <span className="leading-relaxed">{dict.register.consentLabel}</span>
                    </label>

                    {orgs.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-3.5 text-[12px]">
                        <label className="block font-medium text-[var(--text-secondary)]">
                          {dict.orgs.selectOrg} (optional)
                        </label>
                        <select
                          value={selectedOrgId}
                          onChange={(e) => {
                            setSelectedOrgId(e.target.value);
                            if (!e.target.value) setOrgConsent(false);
                          }}
                          data-testid="org-select"
                          className="input-minimal w-full h-10 px-3 text-[13px]"
                        >
                          <option value="">Private only (no organization)</option>
                          {orgs.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} ({o.org_type})
                            </option>
                          ))}
                        </select>
                        {selectedOrgId && (
                          <label className="flex items-start gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={orgConsent}
                              onChange={(e) => setOrgConsent(e.target.checked)}
                              data-testid="org-consent-checkbox"
                              className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                            />
                            <span className="leading-relaxed">
                              Farmer consented to share plot and harvest summaries with this organization.
                            </span>
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {error && <p className="text-[12px] text-[var(--danger)]">{error}</p>}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (!canGoStep2) {
                        setError(dict.register.consentRequired);
                        return;
                      }
                      setError(null);
                      setStep(2);
                    }}
                    className="btn-primary inline-flex h-10 items-center gap-1.5 px-5 text-[13px]"
                  >
                    <span>{dict.app.next}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Plot Name, Map & Area */}
            {step === 2 && (
              <div className="surface-panel p-6 space-y-4">
                <h2 className="font-display text-[24px] font-normal text-[var(--text-primary)]">{dict.register.step2}</h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                      {dict.register.plotName}
                    </label>
                    <input
                      value={plotName}
                      onChange={(e) => setPlotName(e.target.value)}
                      data-testid="plot-name-input"
                      placeholder="e.g. Home Tef Field"
                      className="input-minimal w-full h-11 px-3.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                      {dict.register.areaLabel}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={areaHa}
                      onChange={(e) => setAreaHa(e.target.value)}
                      data-testid="area-ha-input"
                      className="input-minimal w-full h-11 px-3 text-sm tabular-nums"
                    />
                  </div>
                </div>

                <PlotMap
                  geometry={geometry}
                  onGeometryChange={(g, autoArea) => {
                    setGeometry(g);
                    if (autoArea && autoArea > 0) setAreaHa(String(autoArea));
                  }}
                />

                {error && <p className="text-[12px] text-[var(--danger)]">{error}</p>}

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="btn-outline inline-flex h-10 items-center gap-1.5 px-4 text-[13px]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>{dict.app.back}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!canGoStep3) {
                        setError("Please enter a plot name and valid area.");
                        return;
                      }
                      setError(null);
                      setStep(3);
                    }}
                    className="btn-primary inline-flex h-10 items-center gap-1.5 px-5 text-[13px]"
                  >
                    <span>{dict.app.next}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Soil Photo & 3 Voice/Text Questions */}
            {step === 3 && (
              <div className="surface-panel p-6 space-y-5">
                <div>
                  <h2 className="font-display text-[24px] font-normal text-[var(--text-primary)]">{dict.register.step3}</h2>
                  <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                    Photos provide indicative surface cues only — never nutrient numbers.
                  </p>
                </div>

                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3.5 hover:bg-[var(--bg-subtle)] transition">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent)] border border-[var(--border-subtle)]">
                    <Camera className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0 flex-1 text-[13px]">
                    <p className="font-medium text-[var(--text-primary)]">
                      {compressing ? dict.register.compressing : dict.register.takePhoto}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {photoMeta || dict.register.photoLabel}
                    </p>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    data-testid="soil-photo-input"
                    className="hidden"
                    onChange={(e) => void handlePhotoChange(e.target.files?.[0] || null)}
                  />
                </label>

                {photoPreviewUrl && (
                  <div className="space-y-2">
                    <div data-testid="photo-preview-card" className="overflow-hidden rounded-xl border border-[var(--border-subtle)]">
                      <img src={photoPreviewUrl} alt="Soil preview" className="h-32 w-full object-cover" />
                    </div>
                    <label className="flex items-start gap-2 rounded-xl bg-[var(--bg-subtle)] p-2.5 text-[11.5px] text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localPhotoConsent}
                        onChange={(e) => setLocalPhotoConsent(e.target.checked)}
                        data-testid="offline-photo-consent-checkbox"
                        className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                      />
                      <span>
                        Allow keeping this compressed photo on-device if offline (max 1.5 MB; auto-expires after{" "}
                        {OFFLINE_PHOTO_RETENTION_DAYS} days or upon sync).
                      </span>
                    </label>
                  </div>
                )}

                <VoiceOrTextInput
                  label={dict.register.qLastCrop}
                  value={lastCrop}
                  onChange={setLastCrop}
                  onAudioCaptured={(sp, tr) => recordVoiceAnswer("last_crop", sp, tr)}
                  hintKey="last_crop"
                  placeholder="e.g. Chickpea, Tef, Wheat"
                  testId="last-crop-input"
                />
                <VoiceOrTextInput
                  label={dict.register.qInputsUsed}
                  value={inputsUsed}
                  onChange={setInputsUsed}
                  onAudioCaptured={(sp, tr) => recordVoiceAnswer("inputs_used", sp, tr)}
                  hintKey="inputs_used"
                  placeholder="e.g. Compost, NPS"
                  testId="inputs-used-input"
                />
                <VoiceOrTextInput
                  label={dict.register.qProblems}
                  value={problems}
                  onChange={setProblems}
                  onAudioCaptured={(sp, tr) => recordVoiceAnswer("problems", sp, tr)}
                  hintKey="problems"
                  placeholder="e.g. Waterlogging, mild crusting"
                  testId="problems-input"
                />

                {error && <p className="text-[12px] text-[var(--danger)]">{error}</p>}

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="btn-outline inline-flex h-10 items-center gap-1.5 px-4 text-[13px]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>{dict.app.back}</span>
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid="submit-plot-btn"
                    className="btn-primary inline-flex h-10 items-center gap-1.5 px-5 text-[13px]"
                  >
                    <Check className="h-4 w-4" />
                    <span>{submitting ? dict.app.loading : dict.register.submitPlot}</span>
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </WorkspaceShell>
  );
}

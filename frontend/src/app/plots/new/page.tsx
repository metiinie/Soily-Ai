"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { VoiceOrTextInput } from "@/components/VoiceOrTextInput";
import { compressImageFile } from "@/lib/image-compress";
import {
  blobToDataUrl,
  enqueueRegistrationDraft,
  isLikelyNetworkError,
} from "@/lib/offline-sync";
import type { Farmer, PlotGeometry } from "@/lib/types";

const LazyPlotMap = dynamic(() => import("@/components/PlotMap"), {
  ssr: false,
  loading: () => (
    <div className="h-60 w-full animate-pulse rounded-2xl bg-stone-200 flex items-center justify-center text-xs font-semibold text-stone-500">
      Loading map...
    </div>
  ),
});

export default function NewPlotPage() {
  const { dict, user } = useApp();
  const router = useRouter();

  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [farmerMode, setFarmerMode] = useState<"new" | "existing">("new");
  const [selectedFarmerId, setSelectedFarmerId] = useState("");
  const [farmerName, setFarmerName] = useState("");
  const [villageOrWoreda, setVillageOrWoreda] = useState("");
  const [consent, setConsent] = useState(false);

  const [plotName, setPlotName] = useState("");
  const [geometry, setGeometry] = useState<PlotGeometry>({
    type: "Point",
    coordinates: [38.9833, 8.75],
  });
  const [areaHa, setAreaHa] = useState("0.5");

  const [photoPath, setPhotoPath] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [photoInfo, setPhotoInfo] = useState("");
  const [compressing, setCompressing] = useState(false);

  const [lastCrop, setLastCrop] = useState("");
  const [inputsUsed, setInputsUsed] = useState("");
  const [problems, setProblems] = useState("");
  const [voicePaths, setVoicePaths] = useState<
    Record<string, { storage_path: string; transcript: string }>
  >({});

  const [error, setError] = useState<string | null>(null);
  const [savedOffline, setSavedOffline] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/farmers", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { farmers: Farmer[] };
          const list = data.farmers || [];
          setFarmers(list);
          if (list.length > 0) {
            setSelectedFarmerId(list[0].id);
            if (user?.role === "farmer") {
              setFarmerMode("existing");
            }
          }
        }
      })
      .catch(() => {});
  }, [router, user?.role]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    setPhotoInfo("");
    setError(null);
    try {
      const compressed = await compressImageFile(file, 1024, 0.7);
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const dataUrl = await blobToDataUrl(compressed.blob);
        setPhotoDataUrl(dataUrl);
        setPhotoPreviewUrl(dataUrl);
        setPhotoInfo(`${compressed.originalKb} KB → ${compressed.compressedKb} KB (offline)`);
        return;
      }
      const form = new FormData();
      form.append("file", compressed.blob, "soil-photo.jpg");
      const res = await fetch("/api/media/upload", { method: "POST", body: form });
      if (!res.ok) {
        setError("Could not upload photo");
        return;
      }
      const data = (await res.json()) as { storage_path: string };
      setPhotoPath(data.storage_path);
      setPhotoDataUrl("");
      setPhotoPreviewUrl(`/api/media/${data.storage_path}`);
      setPhotoInfo(`${compressed.originalKb} KB → ${compressed.compressedKb} KB`);
    } catch {
      setError("Could not compress or upload photo");
    } finally {
      setCompressing(false);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoPath("");
    setPhotoDataUrl("");
    setPhotoPreviewUrl("");
    setPhotoInfo("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (farmerMode === "new" && !consent) {
      setError(dict.register.consentRequired);
      return;
    }

    const parsedArea = parseFloat(areaHa);
    if (Number.isNaN(parsedArea) || parsedArea <= 0) {
      setError("Enter a valid plot area in hectares");
      return;
    }

    setSubmitting(true);
    setSavedOffline(false);
    const voice_answers = (["last_crop", "inputs_used", "problems"] as const)
      .filter((k) => Boolean(voicePaths[k]))
      .map((k) => ({
        question_key: k,
        storage_path: voicePaths[k].storage_path,
        transcript: voicePaths[k].transcript,
      }));

    const payload = {
      ...(farmerMode === "existing"
        ? { farmer_id: selectedFarmerId }
        : {
            new_farmer: {
              name: farmerName,
              village_or_woreda: villageOrWoreda,
              consent: true as const,
            },
          }),
      name: plotName,
      geometry,
      area_ha: parsedArea,
      last_crop: lastCrop,
      inputs_used: inputsUsed,
      problems,
      photo_storage_path: photoPath || undefined,
      voice_answers,
    };

    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        enqueueRegistrationDraft({
          ...payload,
          ...(photoDataUrl ? { photo_data_url: photoDataUrl } : {}),
        });
        setSavedOffline(true);
        return;
      }

      const res = await fetch("/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { plot?: { id: string }; error?: string };
      if (!res.ok || !data.plot) {
        setError(data.error || "Failed to save plot");
        return;
      }

      router.push(`/plots/${data.plot.id}`);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        enqueueRegistrationDraft({
          ...payload,
          ...(photoDataUrl ? { photo_data_url: photoDataUrl } : {}),
        });
        setSavedOffline(true);
      } else {
        setError("Network error saving plot");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const step1Done =
    farmerMode === "existing"
      ? Boolean(selectedFarmerId)
      : Boolean(farmerName.trim() && villageOrWoreda.trim() && consent);
  const step2Done = Boolean(plotName.trim() && parseFloat(areaHa) > 0);
  const step3Done = Boolean(lastCrop.trim() || inputsUsed.trim() || problems.trim() || photoPreviewUrl);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          href="/"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#e5dfd0] bg-white text-stone-700 shadow-2xs transition hover:bg-stone-50"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-stone-900">
            {dict.register.title}
          </h1>
          <p
            data-testid="register-role-banner"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1a5338]"
          >
            <UserCheck className="h-3.5 w-3.5 shrink-0" />
            <span>
              {user?.role === "agent"
                ? dict.register.roleAgentBanner
                : dict.register.roleFarmerBanner}
            </span>
          </p>
        </div>
      </div>

      {/* Step Progress Indicator */}
      <div className="soily-card grid grid-cols-3 gap-1.5 p-2 text-[11px] font-bold">
        {[
          { num: 1, done: step1Done, label: "Farmer" },
          { num: 2, done: step2Done, label: "Map & Size" },
          { num: 3, done: step3Done, label: "Soil & Notes" },
        ].map((s) => (
          <div
            key={s.num}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 transition ${
              s.done
                ? "bg-emerald-50 text-[#123826]"
                : "bg-[#faf8f3] text-stone-500"
            }`}
          >
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                s.done ? "bg-[#1a5338] text-white" : "bg-stone-200 text-stone-700"
              }`}
            >
              {s.done ? <Check className="h-3 w-3 text-lime-300" /> : s.num}
            </span>
            <span className="truncate">{s.label}</span>
          </div>
        ))}
      </div>

      {/* Section 1: Farmer & Consent */}
      <section className="soily-card p-4 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#123826] text-xs font-extrabold text-lime-300">
            1
          </span>
          <h2 className="text-sm font-extrabold text-stone-900">{dict.register.step1}</h2>
        </div>

        {farmers.length > 0 && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#f2efe5] p-1">
            <button
              type="button"
              onClick={() => setFarmerMode("new")}
              data-testid="farmer-mode-new"
              className={`min-h-[40px] rounded-lg text-xs font-extrabold transition ${
                farmerMode === "new"
                  ? "bg-white text-[#123826] shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              {dict.register.farmerModeNew}
            </button>
            <button
              type="button"
              onClick={() => setFarmerMode("existing")}
              data-testid="farmer-mode-existing"
              className={`min-h-[40px] rounded-lg text-xs font-extrabold transition ${
                farmerMode === "existing"
                  ? "bg-white text-[#123826] shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              {dict.register.farmerModeExisting}
            </button>
          </div>
        )}

        {farmerMode === "existing" && farmers.length > 0 ? (
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700">
              {dict.register.selectFarmer}
            </label>
            <select
              value={selectedFarmerId}
              onChange={(e) => setSelectedFarmerId(e.target.value)}
              data-testid="existing-farmer-select"
              className="soily-input w-full min-h-[48px] px-3.5 text-sm font-semibold"
            >
              {farmers.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.village_or_woreda})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-stone-700">
                {dict.register.farmerName}
              </label>
              <input
                type="text"
                required
                value={farmerName}
                onChange={(e) => setFarmerName(e.target.value)}
                data-testid="farmer-name-input"
                className="soily-input w-full min-h-[48px] px-3.5 text-sm font-medium"
                placeholder="Abebe Bikila"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-stone-700">
                {dict.register.villageOrWoreda}
              </label>
              <input
                type="text"
                required
                value={villageOrWoreda}
                onChange={(e) => setVillageOrWoreda(e.target.value)}
                data-testid="village-input"
                className="soily-input w-full min-h-[48px] px-3.5 text-sm font-medium"
                placeholder="Ada'a Woreda"
              />
            </div>

            <label className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 cursor-pointer transition hover:bg-emerald-50">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                data-testid="consent-checkbox"
                className="mt-0.5 h-5 w-5 shrink-0 accent-[#1a5338]"
              />
              <span className="text-xs leading-relaxed text-stone-800">
                <span className="inline-flex items-center gap-1 font-extrabold text-[#123826] mr-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                </span>
                {dict.register.consentLabel}{" "}
                <Link href="/privacy" className="font-extrabold text-[#123826] underline">
                  {dict.app.privacyLink}
                </Link>
              </span>
            </label>
          </div>
        )}
      </section>

      {/* Section 2: Location & Size */}
      <section className="soily-card p-4 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#123826] text-xs font-extrabold text-lime-300">
            2
          </span>
          <h2 className="text-sm font-extrabold text-stone-900">{dict.register.step2}</h2>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-stone-700">
            {dict.register.plotName}
          </label>
          <input
            type="text"
            required
            value={plotName}
            onChange={(e) => setPlotName(e.target.value)}
            data-testid="plot-name-input"
            className="soily-input w-full min-h-[48px] px-3.5 text-sm font-medium"
            placeholder="Lower Field"
          />
        </div>

        <LazyPlotMap
          geometry={geometry}
          onGeometryChange={(g, computedHa) => {
            setGeometry(g);
            if (computedHa && computedHa > 0) {
              setAreaHa(String(computedHa));
            }
          }}
        />

        <div>
          <label className="mb-1.5 block text-xs font-bold text-stone-700">
            {dict.register.areaLabel}
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={areaHa}
            onChange={(e) => setAreaHa(e.target.value)}
            data-testid="area-ha-input"
            className="soily-input w-full min-h-[48px] px-3.5 text-base font-extrabold tabular-nums"
          />
        </div>
      </section>

      {/* Section 3: One Soil Photo & Three Voice/Text Answers */}
      <section className="soily-card p-4 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#123826] text-xs font-extrabold text-lime-300">
            3
          </span>
          <h2 className="text-sm font-extrabold text-stone-900">{dict.register.step3}</h2>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-bold text-stone-700">
            {dict.register.photoLabel}
          </label>

          {photoPreviewUrl ? (
            <div
              data-testid="photo-preview-card"
              className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2.5"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoPreviewUrl}
                alt="Compressed soil preview"
                className="h-40 w-full rounded-xl object-cover border border-stone-200 shadow-2xs"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>
                    {dict.register.compressedInfo}: {photoInfo}
                  </span>
                </p>
                <div className="flex items-center gap-1.5">
                  <label className="cursor-pointer rounded-xl border border-[#d6d0c2] bg-white px-3 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-50">
                    {dict.register.retakePhoto}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{dict.register.removePhoto}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <label className="flex min-h-[72px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-emerald-400/80 bg-emerald-50/70 px-4 py-4 text-center transition hover:bg-emerald-50">
              {compressing ? (
                <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                  <Camera className="h-5 w-5" />
                </span>
              )}
              <span className="text-xs font-extrabold text-[#123826]">
                {compressing ? dict.register.compressing : dict.register.takePhoto}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoSelect}
                data-testid="soil-photo-input"
                className="hidden"
              />
            </label>
          )}
        </div>

        <VoiceOrTextInput
          label={dict.register.qLastCrop}
          value={lastCrop}
          onChange={setLastCrop}
          hintKey="last_crop"
          testId="last-crop-input"
          onAudioCaptured={(storage_path, transcript) =>
            setVoicePaths((p) => ({ ...p, last_crop: { storage_path, transcript } }))
          }
        />

        <VoiceOrTextInput
          label={dict.register.qInputsUsed}
          value={inputsUsed}
          onChange={setInputsUsed}
          hintKey="inputs_used"
          testId="inputs-used-input"
          onAudioCaptured={(storage_path, transcript) =>
            setVoicePaths((p) => ({ ...p, inputs_used: { storage_path, transcript } }))
          }
        />

        <VoiceOrTextInput
          label={dict.register.qProblems}
          value={problems}
          onChange={setProblems}
          hintKey="problems"
          testId="problems-input"
          onAudioCaptured={(storage_path, transcript) =>
            setVoicePaths((p) => ({ ...p, problems: { storage_path, transcript } }))
          }
        />
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-bold text-rose-900"
        >
          {error}
        </div>
      )}

      {savedOffline && (
        <div
          data-testid="register-offline-saved"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-950 space-y-2"
        >
          <p>{dict.app.savedOfflineBanner}</p>
          <Link href="/" className="inline-block underline font-extrabold">
            {dict.app.back}
          </Link>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || compressing}
        data-testid="submit-plot-btn"
        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#123826] to-[#1e6041] px-4 text-sm font-extrabold text-white shadow-lg transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
      >
        <Sparkles className="h-4.5 w-4.5 text-lime-300" />
        <span>{submitting ? dict.app.loading : dict.register.submitPlot}</span>
      </button>
    </form>
  );
}

"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Camera, CheckCircle2, Loader2 } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { VoiceOrTextInput } from "@/components/VoiceOrTextInput";
import { compressImageFile } from "@/lib/image-compress";
import type { Farmer, PlotGeometry } from "@/lib/types";

const LazyPlotMap = dynamic(() => import("@/components/PlotMap"), {
  ssr: false,
  loading: () => (
    <div className="h-56 w-full animate-pulse rounded-2xl bg-stone-200 flex items-center justify-center text-xs text-stone-500">
      Loading map...
    </div>
  ),
});

export default function NewPlotPage() {
  const { dict } = useApp();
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
  const [photoInfo, setPhotoInfo] = useState("");
  const [compressing, setCompressing] = useState(false);

  const [lastCrop, setLastCrop] = useState("");
  const [inputsUsed, setInputsUsed] = useState("");
  const [problems, setProblems] = useState("");
  const [voicePaths, setVoicePaths] = useState<Record<string, { storage_path: string; transcript: string }>>({});

  const [error, setError] = useState<string | null>(null);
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
          setFarmers(data.farmers || []);
          if (data.farmers?.length > 0) {
            setSelectedFarmerId(data.farmers[0].id);
          }
        }
      })
      .catch(() => {});
  }, [router]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    setPhotoInfo("");
    try {
      const compressed = await compressImageFile(file, 1024, 0.7);
      const form = new FormData();
      form.append("file", compressed.blob, "soil-photo.jpg");
      const res = await fetch("/api/media/upload", { method: "POST", body: form });
      if (res.ok) {
        const data = (await res.json()) as { storage_path: string };
        setPhotoPath(data.storage_path);
        setPhotoInfo(`${compressed.originalKb} KB → ${compressed.compressedKb} KB`);
      }
    } catch {
      setError("Could not compress or upload photo");
    } finally {
      setCompressing(false);
    }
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
    try {
      const voice_answers = (["last_crop", "inputs_used", "problems"] as const)
        .filter((k) => voicePaths[k])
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
                consent: true,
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
    } catch {
      setError("Network error saving plot");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-center gap-2">
        <Link
          href="/"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stone-300 bg-white"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-xl font-extrabold text-stone-900">{dict.register.title}</h1>
      </div>

      {/* Section 1: Farmer & Consent */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3 shadow-xs">
        <h2 className="text-sm font-extrabold text-emerald-900">{dict.register.step1}</h2>

        {farmers.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFarmerMode("new")}
              className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                farmerMode === "new"
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-stone-300 bg-stone-50 text-stone-700"
              }`}
            >
              {dict.register.farmerModeNew}
            </button>
            <button
              type="button"
              onClick={() => setFarmerMode("existing")}
              className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                farmerMode === "existing"
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-stone-300 bg-stone-50 text-stone-700"
              }`}
            >
              {dict.register.farmerModeExisting}
            </button>
          </div>
        )}

        {farmerMode === "existing" && farmers.length > 0 ? (
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              {dict.register.selectFarmer}
            </label>
            <select
              value={selectedFarmerId}
              onChange={(e) => setSelectedFarmerId(e.target.value)}
              className="w-full min-h-[48px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-base"
            >
              {farmers.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.village_or_woreda})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <>
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                {dict.register.farmerName}
              </label>
              <input
                type="text"
                required
                value={farmerName}
                onChange={(e) => setFarmerName(e.target.value)}
                data-testid="farmer-name-input"
                className="w-full min-h-[48px] rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-base"
                placeholder="Abebe Bikila"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                {dict.register.villageOrWoreda}
              </label>
              <input
                type="text"
                required
                value={villageOrWoreda}
                onChange={(e) => setVillageOrWoreda(e.target.value)}
                data-testid="village-input"
                className="w-full min-h-[48px] rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-base"
                placeholder="Ada'a Woreda"
              />
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                data-testid="consent-checkbox"
                className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-700"
              />
              <span className="text-xs leading-relaxed text-stone-800">
                {dict.register.consentLabel}
              </span>
            </label>
          </>
        )}
      </section>

      {/* Section 2: Location & Size */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3 shadow-xs">
        <h2 className="text-sm font-extrabold text-emerald-900">{dict.register.step2}</h2>

        <div>
          <label className="mb-1 block text-xs font-bold text-stone-700">
            {dict.register.plotName}
          </label>
          <input
            type="text"
            required
            value={plotName}
            onChange={(e) => setPlotName(e.target.value)}
            data-testid="plot-name-input"
            className="w-full min-h-[48px] rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-base"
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
          <label className="mb-1 block text-xs font-bold text-stone-700">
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
            className="w-full min-h-[48px] rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-base"
          />
        </div>
      </section>

      {/* Section 3: Soil Photo & 3 Voice/Text Questions */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3 shadow-xs">
        <h2 className="text-sm font-extrabold text-emerald-900">{dict.register.step3}</h2>

        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-stone-700">
            {dict.register.photoLabel}
          </label>
          <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-400 bg-emerald-50 px-3 text-sm font-bold text-emerald-900">
            {compressing ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Camera className="h-5 w-5" />
            )}
            <span>{compressing ? dict.register.compressing : dict.register.takePhoto}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelect}
              className="hidden"
            />
          </label>
          {photoInfo && (
            <p className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {dict.register.compressedInfo}: {photoInfo}
              </span>
            </p>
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
        <div role="alert" className="rounded-xl bg-rose-100 border border-rose-300 p-3 text-sm font-bold text-rose-900">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || compressing}
        data-testid="submit-plot-btn"
        className="w-full min-h-[56px] rounded-2xl bg-emerald-800 px-4 text-base font-extrabold text-white shadow-md active:scale-[0.99] disabled:opacity-60"
      >
        {submitting ? dict.app.loading : dict.register.submitPlot}
      </button>
    </form>
  );
}

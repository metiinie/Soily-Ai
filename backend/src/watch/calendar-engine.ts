import fs from "fs";
import path from "path";
import { z } from "zod";
import type {
  CropId,
  Language,
  Plot,
  SeasonActivity,
  SeasonPlan,
  ThisWeekSummary,
} from "../types";

const LocalizedStringSchema = z.object({
  en: z.string().min(1),
  am: z.string().min(1),
  om: z.string().min(1),
});

const StageSchema = z.object({
  stage_id: z.string().min(1),
  day_from: z.number().int().nonnegative(),
  day_to: z.number().int().nonnegative(),
  label: LocalizedStringSchema,
  next_action: LocalizedStringSchema,
  normal_rain_7d_mm_range: z.tuple([z.number().nonnegative(), z.number().nonnegative()]),
  normal_ndvi_range: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
});

const CropCalendarEntrySchema = z.object({
  crop: z.enum(["wheat", "maize", "tef", "sorghum"]),
  status: z.string().min(1),
  total_days: z.number().int().positive(),
  stages: z.array(StageSchema).min(1),
});

export const CropCalendarFileSchema = z
  .object({
    calendar_version: z.string().min(1),
    validated: z.boolean(),
    source_system: z.string().default("SAMPLE"),
    source_note: z.string().optional(),
    crops: z.array(CropCalendarEntrySchema).min(1),
  })
  .superRefine((data, ctx) => {
    if (data.validated && data.source_system.trim().toUpperCase() === "SAMPLE") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source_system"],
        message: "Validated crop calendars cannot use source_system='SAMPLE'.",
      });
    }
    if (data.validated && /sample/i.test(data.calendar_version)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["calendar_version"],
        message: "Validated crop calendars cannot contain 'sample' in calendar_version.",
      });
    }
    data.crops.forEach((c, idx) => {
      if (data.validated && c.status.trim().toUpperCase() === "SAMPLE") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["crops", idx, "status"],
          message: `Crop calendar ${c.crop} still has status='SAMPLE' while validated=true.`,
        });
      }
    });
  });

export type CropCalendarFile = z.infer<typeof CropCalendarFileSchema>;

function resolveCalendarPath(customPath?: string): string {
  if (customPath) return customPath;
  const envPath = process.env.SOILY_CROP_CALENDAR_PATH;
  if (envPath && envPath.trim()) {
    const resolved = path.isAbsolute(envPath)
      ? envPath
      : path.resolve(process.cwd(), envPath.trim());
    if (!fs.existsSync(resolved)) {
      throw new Error(`Configured crop calendar not found at ${resolved}`);
    }
    return resolved;
  }
  const fromCwd = path.join(process.cwd(), "data", "crop_calendar.json");
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(__dirname, "..", "..", "data", "crop_calendar.json");
}

export function loadCropCalendar(customPath?: string): CropCalendarFile {
  const filePath = resolveCalendarPath(customPath);
  const raw = fs.readFileSync(filePath, "utf-8");
  const json = JSON.parse(raw) as unknown;
  return CropCalendarFileSchema.parse(json);
}

export function assertValidCropCalendar(customPath?: string): CropCalendarFile {
  return loadCropCalendar(customPath);
}

function normalizeCropId(raw: string | undefined): CropId {
  const lower = (raw || "").trim().toLowerCase();
  if (lower.includes("wheat") || lower.includes("ስንዴ") || lower.includes("qamadii")) {
    return "wheat";
  }
  if (lower.includes("maize") || lower.includes("በቆሎ") || lower.includes("boqqolloo")) {
    return "maize";
  }
  if (lower.includes("sorghum") || lower.includes("ማሽላ") || lower.includes("bisingaa")) {
    return "sorghum";
  }
  return "tef";
}

function daysBetweenDates(fromDateStr: string, toDateStr: string): number {
  const fromMs = Date.parse(`${fromDateStr}T00:00:00Z`);
  const toMs = Date.parse(`${toDateStr}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.max(0, Math.floor((toMs - fromMs) / 86_400_000));
}

export function getThisWeekSummary(params: {
  plot: Pick<Plot, "last_crop">;
  activities: SeasonActivity[];
  plan: SeasonPlan | null;
  observedDate?: string;
  language?: Language;
  calendarPath?: string;
}): ThisWeekSummary {
  const { plot, activities, plan, language = "en", calendarPath } = params;
  const observedDate = params.observedDate || new Date().toISOString().slice(0, 10);
  const calendar = loadCropCalendar(calendarPath);

  const withPlanting = [...activities]
    .filter((a) => Boolean(a.planting_date))
    .sort((a, b) => (b.planting_date || "").localeCompare(a.planting_date || ""));
  const latestActivity = activities[0];
  const plantingEntry = withPlanting[0];

  const cropId = normalizeCropId(
    plantingEntry?.crop || latestActivity?.crop || plan?.crop || plot.last_crop
  );
  const cropSpec = calendar.crops.find((c) => c.crop === cropId) || calendar.crops[0];

  const plantingDate = plantingEntry?.planting_date || null;
  const dap = plantingDate ? daysBetweenDates(plantingDate, observedDate) : null;

  const stage =
    dap !== null
      ? cropSpec.stages.find((s) => dap >= s.day_from && dap <= s.day_to) ||
        cropSpec.stages[cropSpec.stages.length - 1]
      : cropSpec.stages[0];

  const noPlantingPrompt: Record<Language, string> = {
    en: "Log your crop and planting date below so Watch can track the exact crop stage.",
    am: "ትክክለኛውን የሰብል ደረጃ ለመከታተል ሰብሉን እና የተዘራበትን ቀን ከታች ይመዝግቡ።",
    om: "Sadarkaa midhaanii sirrii hordofuuf midhaanii fi guyyaa facaasaa armaan gaditti galmeessi.",
  };

  return {
    crop: cropSpec.crop,
    crop_stage_id: stage.stage_id,
    stage_label: (stage.label as Record<string, string>)[language] || stage.label.en,
    days_after_planting: dap,
    planting_date: plantingDate,
    next_action:
      dap !== null
        ? (stage.next_action as Record<string, string>)[language] || stage.next_action.en
        : noPlantingPrompt[language] || noPlantingPrompt.en,
    normal_rain_7d_mm_range: stage.normal_rain_7d_mm_range,
    normal_ndvi_range: stage.normal_ndvi_range,
    validated: Boolean(calendar.validated),
    calendar_version: calendar.calendar_version,
    source_system: calendar.source_system || "SAMPLE",
    has_planting_date: plantingDate !== null,
  };
}

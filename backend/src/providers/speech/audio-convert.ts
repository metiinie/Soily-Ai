import { execFile } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export type AudioFormat = "wav" | "mp3" | "webm" | "mp4" | "ogg" | "unknown";

export function detectAudioFormat(mimeType: string, buffer?: Buffer): AudioFormat {
  const lower = (mimeType || "").toLowerCase();
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  if (lower.includes("webm")) return "webm";
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) return "mp4";
  if (lower.includes("ogg")) return "ogg";

  if (buffer && buffer.length >= 12) {
    const head = buffer.subarray(0, 4).toString("ascii");
    if (head === "RIFF") return "wav";
    if (head === "OggS") return "ogg";
    if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
      return "webm";
    }
    if (buffer.subarray(4, 8).toString("ascii") === "ftyp") return "mp4";
  }

  return "unknown";
}

/**
 * Converts browser audio (e.g. webm/opus, mp4) to 16kHz mono WAV when ffmpeg is available.
 * If already wav/mp3 or ffmpeg is unavailable, returns the original buffer & format.
 */
export async function convertAudioToWavIfNeeded(
  buffer: Buffer,
  mimeType: string
): Promise<{ buffer: Buffer; mimeType: string; ext: string; converted: boolean }> {
  const fmt = detectAudioFormat(mimeType, buffer);
  if (fmt === "wav") {
    return { buffer, mimeType: "audio/wav", ext: "wav", converted: false };
  }
  if (fmt === "mp3") {
    return { buffer, mimeType: "audio/mpeg", ext: "mp3", converted: false };
  }

  const ext = fmt === "unknown" ? "webm" : fmt;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-audio-"));
  const inputPath = path.join(tmpDir, `input.${ext}`);
  const outputPath = path.join(tmpDir, "output.wav");

  try {
    await fs.writeFile(inputPath, buffer);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inputPath, "-ar", "16000", "-ac", "1", "-f", "wav", outputPath],
      { timeout: 15_000 }
    );
    const wavBuffer = await fs.readFile(outputPath);
    return { buffer: wavBuffer, mimeType: "audio/wav", ext: "wav", converted: true };
  } catch {
    // Graceful pass-through if ffmpeg is not installed on the host
    return {
      buffer,
      mimeType: mimeType || `audio/${ext}`,
      ext,
      converted: false,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Creates a small valid 16kHz PCM WAV tone so mock TTS returns real playable audio.
 */
export function buildSyntheticWavTone(durationMs = 550, freqHz = 523.25): Buffer {
  const sampleRate = 16000;
  const numSamples = Math.floor((sampleRate * durationMs) / 1000);
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // PCM
  buffer.writeUInt16LE(1, 20); // Linear PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const envelope = Math.min(1, i / 400) * Math.min(1, (numSamples - i) / 800);
    const sample = Math.sin(2 * Math.PI * freqHz * t) * 0.2 * envelope;
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return buffer;
}



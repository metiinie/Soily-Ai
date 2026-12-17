import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleApiRequest } from "../../src/router";

let tmpDataDir = "";

beforeAll(async () => {
  tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-reg-test-"));
  process.env.SOILY_DATA_DIR = tmpDataDir;
});

afterAll(async () => {
  delete process.env.SOILY_DATA_DIR;
  if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
});

async function loginAs(email: string): Promise<string> {
  const res = await handleApiRequest(
    new Request("http://127.0.0.1:4000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "demo-password" }),
    })
  );
  expect(res.status).toBe(200);
  const raw = res.headers.get("set-cookie") || "";
  return raw.split(";")[0];
}

describe("Phase 1 Register API (farmer & agent, pin/boundary, photo, 3 voice answers, RLS)", () => {
  it("requires consent when registering a new farmer", async () => {
    const cookie = await loginAs("farmer@soily.demo");
    const res = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          new_farmer: {
            name: "No Consent Farmer",
            village_or_woreda: "Ada'a",
            consent: false,
          },
          name: "Test Plot",
          geometry: { type: "Point", coordinates: [38.98, 8.75] },
          area_ha: 0.5,
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("allows a development agent to register a farmer with polygon boundary, soil photo, and 3 voice answers, and enforces RLS", async () => {
    const agentCookie = await loginAs("agent@soily.demo");
    const farmerCookie = await loginAs("farmer@soily.demo");

    // 1. Upload compressed soil photo privately
    const photoForm = new FormData();
    photoForm.append(
      "file",
      new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])], { type: "image/jpeg" }),
      "soil.jpg"
    );
    const photoUpload = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/media/upload", {
        method: "POST",
        headers: { cookie: agentCookie },
        body: photoForm,
      })
    );
    expect(photoUpload.status).toBe(201);
    const { storage_path: photoPath } = (await photoUpload.json()) as { storage_path: string };

    // 2. Upload voice audio for last_crop
    const voiceForm = new FormData();
    voiceForm.append("file", new Blob([Uint8Array.from([1, 2, 3, 4])], { type: "audio/webm" }), "q1.webm");
    const voiceUpload = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/media/upload", {
        method: "POST",
        headers: { cookie: agentCookie },
        body: voiceForm,
      })
    );
    expect(voiceUpload.status).toBe(201);
    const { storage_path: voicePath } = (await voiceUpload.json()) as { storage_path: string };

    // 3. Register plot with polygon boundary + 3 voice answers
    const createRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: agentCookie },
        body: JSON.stringify({
          new_farmer: {
            name: "Girma Wolde",
            village_or_woreda: "Lume Woreda",
            consent: true,
          },
          name: "Agent Polygon Plot",
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [39.0, 8.6],
                [39.001, 8.6],
                [39.001, 8.601],
                [39.0, 8.601],
                [39.0, 8.6],
              ],
            ],
          },
          area_ha: 1.23,
          last_crop: "Tef",
          inputs_used: "100 kg NPS",
          problems: "Crusting after rain",
          photo_storage_path: photoPath,
          voice_answers: [
            { question_key: "last_crop", storage_path: voicePath, transcript: "Tef" },
            { question_key: "inputs_used", storage_path: "", transcript: "100 kg NPS" },
            { question_key: "problems", storage_path: "", transcript: "Crusting after rain" },
          ],
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { plot } = (await createRes.json()) as { plot: { id: string; geometry: { type: string } } };
    expect(plot.geometry.type).toBe("Polygon");

    // 4. Verify agent reads plot + 4 media items (1 photo + 3 voice answers)
    const detailRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, {
        headers: { cookie: agentCookie },
      })
    );
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as { media: Array<{ kind: string }> };
    expect(detail.media.filter((m) => m.kind === "soil_photo")).toHaveLength(1);
    expect(detail.media.filter((m) => m.kind === "voice_answer")).toHaveLength(3);

    // 5. Verify RLS isolation: another user (farmer) CANNOT read agent's plot or private photo
    const crossPlot = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, {
        headers: { cookie: farmerCookie },
      })
    );
    expect(crossPlot.status).toBe(404);

    const crossMedia = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/media/${encodeURIComponent(photoPath)}`, {
        headers: { cookie: farmerCookie },
      })
    );
    expect(crossMedia.status).toBe(404);
  });
});

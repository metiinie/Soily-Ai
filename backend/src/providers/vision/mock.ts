import type { PhotoCues } from "../../types";
import { sanitizePhotoCues, type VisionProvider } from "./types";

export class MockVisionProvider implements VisionProvider {
  readonly name = "mock-vision";

  async analyzeSoilPhoto(imageBuffer: Buffer, _mimeType?: string): Promise<PhotoCues> {
    // Deterministic cues based on image size so repeated tests stay stable
    const mod = imageBuffer.length % 3;
    if (mod === 0) {
      return sanitizePhotoCues({
        colour: "Dark brown",
        surface_condition: "Crumbly / tilled",
        erosion_signs: "None visible",
        confidence: "medium",
      });
    }
    if (mod === 1) {
      return sanitizePhotoCues({
        colour: "Reddish brown",
        surface_condition: "Slightly crusted",
        erosion_signs: "Mild sheet wash",
        confidence: "low",
      });
    }
    return sanitizePhotoCues({
      colour: "Dark grey / black",
      surface_condition: "Cloddy / cracking",
      erosion_signs: "Surface cracks when dry",
      confidence: "medium",
    });
  }
}



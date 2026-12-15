import { MockDataRepository } from "./mock-repo";
import { isSupabaseConfigured, type DataRepository } from "./repository";
import { SupabaseDataRepository } from "./supabase-repo";

export type { DataRepository };
export { isSupabaseConfigured };

export function getRepository(cookieHeader = "", setCookiesOut: string[] = []): DataRepository {
  if (isSupabaseConfigured()) {
    return new SupabaseDataRepository(cookieHeader, setCookiesOut);
  }
  return new MockDataRepository();
}


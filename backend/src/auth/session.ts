import crypto from "crypto";
import {
  createLocalUser,
  findLocalUserById,
  verifyLocalCredentials,
} from "../data/mock-repo";
import { isSupabaseConfigured } from "../data/repository";
import { createSupabaseClientForRequest } from "../data/supabase-repo";
import type { Language, Role, UserProfile } from "../types";

const SESSION_COOKIE = "soily_session";
const SECRET = (() => {
  const configured = process.env.SOILY_SESSION_SECRET;
  if (process.env.SOILY_ENV === "production" && (!configured || configured === "soily-phase0-local-dev-secret")) {
    throw new Error("SECURITY: SOILY_SESSION_SECRET must be set to a strong secret in production.");
  }
  return configured || "soily-phase0-local-dev-secret";
})();

function parseCookies(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function signToken(payload: string): string {
  const b64 = Buffer.from(payload, "utf-8").toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(b64).digest("base64url");
  return `${b64}.${sig}`;
}

function verifyToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = crypto.createHmac("sha256", SECRET).update(b64).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return Buffer.from(b64, "base64url").toString("utf-8");
}

function buildCookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export async function getCurrentUser(
  cookieHeader: string,
  setCookiesOut: string[]
): Promise<UserProfile | null> {
  if (isSupabaseConfigured()) {
    const supabase = createSupabaseClientForRequest(cookieHeader, setCookiesOut);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, language, full_name")
      .eq("id", user.id)
      .maybeSingle();

    return {
      id: user.id,
      email: user.email || "",
      role: (profile?.role as Role) || "farmer",
      language: (profile?.language as Language) || "en",
      full_name: profile?.full_name || undefined,
    };
  }

  const cookies = parseCookies(cookieHeader);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const userId = verifyToken(raw);
  if (!userId) return null;
  return findLocalUserById(userId);
}

export async function signInUser(
  email: string,
  password: string,
  cookieHeader: string,
  setCookiesOut: string[]
): Promise<UserProfile> {
  if (isSupabaseConfigured()) {
    const supabase = createSupabaseClientForRequest(cookieHeader, setCookiesOut);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      throw new Error(error?.message || "Invalid credentials");
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, language, full_name")
      .eq("id", data.user.id)
      .maybeSingle();

    return {
      id: data.user.id,
      email: data.user.email || email,
      role: (profile?.role as Role) || "farmer",
      language: (profile?.language as Language) || "en",
      full_name: profile?.full_name || undefined,
    };
  }

  const user = await verifyLocalCredentials(email, password);
  if (!user) {
    throw new Error("Invalid email or password");
  }
  setCookiesOut.push(buildCookie(SESSION_COOKIE, signToken(user.id), 60 * 60 * 24 * 14));
  return user;
}

export async function signUpUser(
  input: {
    email: string;
    password: string;
    role: Role;
    language: Language;
    full_name?: string;
  },
  cookieHeader: string,
  setCookiesOut: string[]
): Promise<UserProfile> {
  if (isSupabaseConfigured()) {
    const supabase = createSupabaseClientForRequest(cookieHeader, setCookiesOut);
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { role: input.role, language: input.language } },
    });
    if (error || !data.user) {
      throw new Error(error?.message || "Sign up failed");
    }
    await supabase.from("profiles").upsert({
      id: data.user.id,
      role: input.role,
      language: input.language,
      full_name: input.full_name || null,
    });
    return {
      id: data.user.id,
      email: data.user.email || input.email,
      role: input.role,
      language: input.language,
      full_name: input.full_name,
    };
  }

  const user = await createLocalUser(input);
  setCookiesOut.push(buildCookie(SESSION_COOKIE, signToken(user.id), 60 * 60 * 24 * 14));
  return user;
}

export async function signOutUser(
  cookieHeader: string,
  setCookiesOut: string[]
): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = createSupabaseClientForRequest(cookieHeader, setCookiesOut);
    await supabase.auth.signOut();
    return;
  }
  setCookiesOut.push(buildCookie(SESSION_COOKIE, "", 0));
}

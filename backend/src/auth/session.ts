import crypto from "crypto";
import {
  createLocalUser,
  findLocalUserById,
  verifyLocalCredentials,
} from "../data/sqlite-repo";
import type { Language, Role, UserProfile } from "../types";

const SESSION_COOKIE = "soily_session";
const SECRET = (() => {
  const configured = process.env.SOILY_SESSION_SECRET;
  if (
    process.env.SOILY_ENV === "production" &&
    (!configured || configured === "soily-phase0-local-dev-secret")
  ) {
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

function shouldUseSecureCookie(): boolean {
  if (process.env.SOILY_COOKIE_SECURE === "true") return true;
  if (process.env.SOILY_COOKIE_SECURE === "false") return false;
  if (process.env.SOILY_ENV === "production") return true;
  return (process.env.CORS_ORIGIN || "").trim().toLowerCase().startsWith("https://");
}

function buildCookie(name: string, value: string, maxAgeSeconds: number): string {
  const secureAttr = shouldUseSecureCookie() ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax${secureAttr}; Max-Age=${maxAgeSeconds}`;
}

export async function getCurrentUser(
  cookieHeader: string,
  _setCookiesOut: string[]
): Promise<UserProfile | null> {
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
  _cookieHeader: string,
  setCookiesOut: string[]
): Promise<UserProfile> {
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
  _cookieHeader: string,
  setCookiesOut: string[]
): Promise<UserProfile> {
  const user = await createLocalUser(input);
  setCookiesOut.push(buildCookie(SESSION_COOKIE, signToken(user.id), 60 * 60 * 24 * 14));
  return user;
}

export async function signOutUser(
  _cookieHeader: string,
  setCookiesOut: string[]
): Promise<void> {
  setCookiesOut.push(buildCookie(SESSION_COOKIE, "", 0));
}

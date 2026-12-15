import crypto from "crypto";
import { cookies } from "next/headers";
import {
  createLocalUser,
  findLocalUserById,
  verifyLocalCredentials,
} from "@/lib/data/mock-repo";
import { isSupabaseConfigured } from "@/lib/data/repository";
import { createSupabaseServer } from "@/lib/data/supabase-repo";
import type { Language, Role, UserProfile } from "@/lib/types";

const SESSION_COOKIE = "soily_session";
const SECRET = process.env.SOILY_SESSION_SECRET || "soily-phase0-local-dev-secret";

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

export async function getCurrentUser(): Promise<UserProfile | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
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

  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const userId = verifyToken(raw);
  if (!userId) return null;
  return findLocalUserById(userId);
}

export async function signInUser(email: string, password: string): Promise<UserProfile> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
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
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, signToken(user.id), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return user;
}

export async function signUpUser(input: {
  email: string;
  password: string;
  role: Role;
  language: Language;
  full_name?: string;
}): Promise<UserProfile> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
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
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, signToken(user.id), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return user;
}

export async function signOutUser(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    await supabase.auth.signOut();
    return;
  }
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

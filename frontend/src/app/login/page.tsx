"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Lock,
  Mail,
  ShieldCheck,
  Sprout,
  UserCheck,
  Users,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { Role, UserProfile } from "@/lib/types";

export default function LoginPage() {
  const { dict, config, language, setUser } = useApp();
  const router = useRouter();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("farmer");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint = mode === "signin" ? "/api/auth/login" : "/api/auth/signup";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, role, language }),
      });
      const data = (await res.json()) as { user?: UserProfile; error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      setUser(data.user ?? null);
      router.push(data.user?.role === "partner" ? "/partner" : "/");
      router.refresh();
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string) => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoEmail, password: "demo-password" }),
      });
      const data = (await res.json()) as { user?: UserProfile; error?: string };
      if (!res.ok) {
        setError(data.error || "Demo login failed");
        return;
      }
      setUser(data.user ?? null);
      router.push(data.user?.role === "partner" ? "/partner" : "/");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-4">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#123826] via-[#1a5338] to-[#236946] p-5 text-white shadow-[0_12px_30px_-10px_rgba(18,56,38,0.45)]">
        <div
          className="pointer-events-none absolute -right-8 -top-8 h-36 w-36 rounded-full bg-lime-300/10 blur-xl"
          aria-hidden="true"
        />
        <div className="relative flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-lime-300/35 backdrop-blur-xs">
            <Sprout className="h-6.5 w-6.5 text-lime-300" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-extrabold tracking-tight text-white">{dict.auth.title}</h1>
            <p className="text-xs leading-relaxed text-emerald-100/90">{dict.auth.subtitle}</p>
          </div>
        </div>
      </div>

      {/* Main Auth Card */}
      <div className="soily-card p-5 space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#f2efe5] p-1">
          <button
            type="button"
            onClick={() => setMode("signin")}
            className={`min-h-[38px] rounded-lg text-xs font-extrabold transition ${
              mode === "signin"
                ? "bg-white text-[#123826] shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            {dict.auth.signIn}
          </button>
          <button
            type="button"
            onClick={() => setMode("signup")}
            className={`min-h-[38px] rounded-lg text-xs font-extrabold transition ${
              mode === "signup"
                ? "bg-white text-[#123826] shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            {dict.auth.signUp}
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700">
              {dict.auth.email}
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-4.5 w-4.5 text-stone-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="auth-email"
                className="soily-input w-full min-h-[48px] pl-10 pr-3.5 text-sm font-medium"
                placeholder="farmer@example.com"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700">
              {dict.auth.password}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4.5 w-4.5 text-stone-400" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-testid="auth-password"
                className="soily-input w-full min-h-[48px] pl-10 pr-3.5 text-sm font-medium"
                placeholder="••••••••"
              />
            </div>
          </div>

          {mode === "signup" && (
            <div>
              <label className="mb-1.5 block text-xs font-bold text-stone-700">
                {dict.auth.role}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["farmer", "agent", "partner"] as Role[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
                      role === r
                        ? "border-[#1a5338] bg-[#1a5338] text-white shadow-xs"
                        : "border-[#e5dfd0] bg-[#faf8f3] text-stone-700 hover:bg-stone-100"
                    }`}
                  >
                    {r === "farmer"
                      ? dict.auth.roleFarmer
                      : r === "agent"
                        ? dict.auth.roleAgent
                        : dict.sharing.rolePartner}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            data-testid="auth-submit"
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#123826] to-[#1e6041] px-4 text-sm font-extrabold text-white shadow-md transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            <span>
              {busy
                ? dict.app.loading
                : mode === "signin"
                  ? dict.auth.signIn
                  : dict.auth.signUp}
            </span>
            {!busy && <ArrowRight className="h-4 w-4 text-lime-300" />}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          className="w-full min-h-[36px] text-center text-xs font-bold text-[#1a5338] hover:underline"
        >
          {mode === "signin" ? dict.auth.switchToSignUp : dict.auth.switchToSignIn}
        </button>
      </div>

      {/* Quick Demo Accounts */}
      {config.zeroKeyMode && (
        <div className="soily-card border-emerald-200/80 bg-gradient-to-b from-emerald-50/80 to-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#123826]">
              <UserCheck className="h-4 w-4 text-emerald-700" />
              <span>{dict.auth.demoAccounts}</span>
            </div>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
              1-tap
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => quickDemoLogin("farmer@soily.demo")}
              data-testid="demo-farmer-btn"
              className="flex min-h-[50px] items-center justify-between rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 active:scale-[0.99] disabled:opacity-60"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
                  <Sprout className="h-4 w-4" />
                </span>
                <span className="text-xs font-extrabold text-stone-900">
                  {dict.auth.demoFarmer}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 text-emerald-700" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => quickDemoLogin("agent@soily.demo")}
              data-testid="demo-agent-btn"
              className="flex min-h-[50px] items-center justify-between rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 active:scale-[0.99] disabled:opacity-60"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                  <Users className="h-4 w-4" />
                </span>
                <span className="text-xs font-extrabold text-stone-900">
                  {dict.auth.demoAgent}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 text-emerald-700" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => quickDemoLogin("lender@soily.demo")}
              data-testid="demo-lender-btn"
              className="flex min-h-[50px] items-center justify-between rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 active:scale-[0.99] disabled:opacity-60"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100 text-sky-800">
                  <Building2 className="h-4 w-4" />
                </span>
                <span className="text-xs font-extrabold text-stone-900">
                  {dict.sharing.demoLender}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 text-emerald-700" />
            </button>
          </div>
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-stone-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
            <span>Private by default · Row-level scoped demo data</span>
          </p>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sprout, UserCheck } from "lucide-react";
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
    <div className="space-y-5">
      <div className="rounded-2xl bg-white p-5 shadow-xs border border-stone-200">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
            <Sprout className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-stone-900">{dict.auth.title}</h1>
            <p className="text-xs text-stone-600">{dict.auth.subtitle}</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              {dict.auth.email}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="auth-email"
              className="w-full min-h-[48px] rounded-xl border border-stone-300 px-3.5 text-base"
              placeholder="farmer@example.com"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              {dict.auth.password}
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="auth-password"
              className="w-full min-h-[48px] rounded-xl border border-stone-300 px-3.5 text-base"
              placeholder="••••••••"
            />
          </div>

          {mode === "signup" && (
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                {dict.auth.role}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["farmer", "agent", "partner"] as Role[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`min-h-[48px] rounded-xl border px-2 text-xs font-bold ${
                      role === r
                        ? "border-emerald-700 bg-emerald-700 text-white"
                        : "border-stone-300 bg-stone-50 text-stone-800"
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
            <p role="alert" className="rounded-xl bg-rose-50 p-2.5 text-xs font-semibold text-rose-800">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            data-testid="auth-submit"
            className="w-full min-h-[52px] rounded-xl bg-emerald-800 px-4 text-base font-bold text-white shadow-sm active:scale-[0.99] disabled:opacity-60"
          >
            {busy
              ? dict.app.loading
              : mode === "signin"
              ? dict.auth.signIn
              : dict.auth.signUp}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          className="mt-3 w-full min-h-[44px] text-center text-sm font-semibold text-emerald-800"
        >
          {mode === "signin" ? dict.auth.switchToSignUp : dict.auth.switchToSignIn}
        </button>
      </div>

      {config.zeroKeyMode && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
            <UserCheck className="h-4 w-4" />
            <span>{dict.auth.demoAccounts}</span>
          </div>
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => quickDemoLogin("farmer@soily.demo")}
              data-testid="demo-farmer-btn"
              className="min-h-[48px] rounded-xl border border-emerald-400 bg-white px-3 text-sm font-bold text-emerald-950 shadow-xs"
            >
              {dict.auth.demoFarmer}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => quickDemoLogin("agent@soily.demo")}
              data-testid="demo-agent-btn"
              className="min-h-[48px] rounded-xl border border-emerald-400 bg-white px-3 text-sm font-bold text-emerald-950 shadow-xs"
            >
              {dict.auth.demoAgent}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => quickDemoLogin("lender@soily.demo")}
              data-testid="demo-lender-btn"
              className="min-h-[48px] rounded-xl border border-emerald-400 bg-white px-3 text-sm font-bold text-emerald-950 shadow-xs"
            >
              {dict.sharing.demoLender}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

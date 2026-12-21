"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Moon, Sprout, Sun } from "lucide-react";
import { isMachineTranslated, SUPPORTED_LANGUAGES } from "@/i18n";
import { useApp } from "@/components/AppContext";
import type { Language, Role, UserProfile } from "@/lib/types";

export default function LoginPage() {
  const { dict, config, language, setLanguage, theme, toggleTheme, setUser } = useApp();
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
    <div
      className="flex min-h-[100dvh] flex-col px-4 py-5"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sprout className="h-5 w-5" style={{ color: "var(--accent)" }} />
          <span className="font-display text-[20px] font-medium tracking-tight">
            {dict.app.name}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isMachineTranslated(language) && (
            <span
              data-testid="translation-review-badge"
              className="rounded-full px-2 py-0.5 text-[10px] font-medium"
              style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
            >
              NEEDS NATIVE REVIEW
            </span>
          )}
          <div
            className="flex items-center gap-0.5 rounded-lg p-0.5"
            style={{ backgroundColor: "var(--bg-subtle)" }}
            role="group"
            aria-label="Language"
          >
            {SUPPORTED_LANGUAGES.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLanguage(opt.code as Language)}
                data-testid={`lang-${opt.code}`}
                className="rounded-md px-2 py-1 text-[11px] font-medium transition"
                style={
                  language === opt.code
                    ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="btn-ghost flex h-8 w-8 items-center justify-center"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-[380px] space-y-6 animate-fade-up">
          <div className="text-center space-y-2">
            <h1 className="font-display text-[32px] font-normal tracking-tight leading-tight">
              {dict.auth.title}
            </h1>
            <p className="text-[14px]" style={{ color: "var(--text-secondary)" }}>
              {dict.auth.subtitle}
            </p>
          </div>

          <div
            className="rounded-3xl border border-[var(--border-subtle)] p-6 space-y-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              boxShadow: "var(--composer-shadow)",
            }}
          >
            <form onSubmit={submit} className="space-y-3">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="auth-email"
                placeholder={dict.auth.email}
                className="input-minimal w-full h-11 px-4 text-[14px]"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-testid="auth-password"
                placeholder={dict.auth.password}
                className="input-minimal w-full h-11 px-4 text-[14px]"
              />

              {mode === "signup" && (
                <div
                  className="grid grid-cols-3 gap-1 rounded-xl p-1 text-[12px]"
                  style={{ backgroundColor: "var(--bg-subtle)" }}
                >
                  {(["farmer", "agent", "partner"] as Role[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      className="rounded-lg py-1.5 font-medium transition"
                      style={
                        role === r
                          ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                          : { color: "var(--text-secondary)" }
                      }
                    >
                      {r === "farmer"
                        ? dict.auth.roleFarmer
                        : r === "agent"
                          ? dict.auth.roleAgent
                          : dict.sharing.rolePartner}
                    </button>
                  ))}
                </div>
              )}

              {error && (
                <p role="alert" className="text-[12px]" style={{ color: "var(--danger)" }}>
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                data-testid="auth-submit"
                className="btn-primary flex h-11 w-full items-center justify-center gap-2 text-[14px]"
              >
                <span>
                  {busy
                    ? dict.app.loading
                    : mode === "signin"
                      ? dict.auth.signIn
                      : dict.auth.signUp}
                </span>
                {!busy && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <button
              type="button"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
              className="w-full text-center text-[12.5px] transition hover:underline"
              style={{ color: "var(--text-secondary)" }}
            >
              {mode === "signin" ? dict.auth.switchToSignUp : dict.auth.switchToSignIn}
            </button>

            {config.zeroKeyMode && (
              <div className="border-t border-[var(--border-subtle)] pt-4 space-y-2">
                <p
                  className="text-[11px] font-medium text-center"
                  style={{ color: "var(--text-muted)" }}
                >
                  {dict.auth.demoAccounts}
                </p>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void quickDemoLogin("farmer@soily.demo")}
                    data-testid="demo-farmer-btn"
                    className="btn-outline flex h-10 w-full items-center justify-between px-4 text-[13px]"
                  >
                    <span>{dict.auth.demoFarmer}</span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void quickDemoLogin("agent@soily.demo")}
                    data-testid="demo-agent-btn"
                    className="btn-outline flex h-10 w-full items-center justify-between px-4 text-[13px]"
                  >
                    <span>{dict.auth.demoAgent}</span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void quickDemoLogin("lender@soily.demo")}
                    data-testid="demo-lender-btn"
                    className="btn-outline flex h-10 w-full items-center justify-between px-4 text-[13px]"
                  >
                    <span>{dict.sharing.demoLender}</span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                </div>
              </div>
            )}
          </div>

          <div
            className="text-center space-y-1 text-[11px]"
            style={{ color: "var(--text-muted)" }}
          >
            {!config.rulesValidated && (
              <p data-testid="demo-guidance-banner" style={{ color: "var(--warn)" }}>
                {dict.app.demoBanner}
              </p>
            )}
            <Link href="/privacy" className="hover:underline">
              {dict.app.privacyLink}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

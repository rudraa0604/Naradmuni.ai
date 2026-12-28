"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, KeyRound, LayoutDashboard, LogOut, Settings, Shield, Trash2, Wallet } from "lucide-react";

import {
  changePassword,
  deleteAccount,
  getMe,
  loginAccount,
  logoutAccount,
} from "@/lib/api";
import { loginSchema, type LoginFormValues } from "@/lib/schemas";
import type { UserProfile } from "@/lib/types";
import { NaradLoader } from "@/components/NaradLoader";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

async function checkIsAdmin(): Promise<boolean> {
  try {
    const r = await fetch(`${API_BASE}/terminal/flags`, {
      credentials: "include",
      cache: "no-store",
    });
    if (!r.ok) return false;
    const d = await r.json();
    return d?.role === "admin";
  } catch {
    return false;
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checking, setChecking] = useState(true);
  const [showPw, setShowPw] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const [currPw, setCurrPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    getMe()
      .then(async (profile) => {
        setUser(profile);
        setIsAdmin(await checkIsAdmin());
      })
      .catch(() => {
        setUser(null);
        setIsAdmin(false);
      })
      .finally(() => setChecking(false));
  }, []);

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const profile = await loginAccount(values);
      const admin = await checkIsAdmin();
      setUser(profile);
      setIsAdmin(admin);
      router.refresh();
      if (admin) {
        router.push("/admin/dashboard");
      }
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Invalid email or password."
      );
    }
  };

  const handleLogout = async () => {
    await logoutAccount();
    setUser(null);
    setIsAdmin(false);
  };

  const handleDeleteAccount = async () => {
    if (!confirm("Delete your account and saved data permanently?")) return;
    await deleteAccount();
    setUser(null);
    setIsAdmin(false);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg("");
    try {
      await changePassword({ current_password: currPw, new_password: newPw });
      setCurrPw("");
      setNewPw("");
      setPwMsg("Password updated successfully.");
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : "Could not update password.");
    }
  };

  if (checking) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <NaradLoader variant="compact" titleEn="Checking session..." titleHi="अकाउंट सत्र जाँच रहे हैं..." />
      </main>
    );
  }

  if (user) {
    return (
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <section className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                {isAdmin ? "Owner Admin Account" : "Your Account"}
              </h1>
              <p className="mt-1 text-sm text-[#475569]">
                Signed in as <strong className="text-[#0F172A]">{user.email}</strong>
                {isAdmin && (
                  <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    Admin
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {isAdmin && (
                <>
                  <Link
                    href="/admin/dashboard"
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#047857] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#065F46]"
                  >
                    <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                    Open Admin Dashboard
                  </Link>
                  <Link
                    href="/admin/terminal"
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-4 text-sm font-medium text-[#0F172A] hover:bg-[#ECFDF5]"
                  >
                    <Shield className="h-4 w-4 text-[#047857]" aria-hidden="true" />
                    Terminal Admin
                  </Link>
                  <Link
                    href="/admin/llm"
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-4 text-sm font-medium text-[#0369A1]"
                  >
                    <Settings className="h-4 w-4" aria-hidden="true" />
                    LLM Monitor
                  </Link>
                </>
              )}
              <Link
                href="/paper"
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-4 text-sm font-medium text-[#0F172A] hover:bg-[#ECFDF5]"
              >
                <Wallet className="h-4 w-4 text-amber-600" aria-hidden="true" />
                Paper Trading
              </Link>
              <Link
                href="/watchlist"
                className={`inline-flex h-11 items-center rounded-xl px-4 text-sm font-semibold ${
                  isAdmin
                    ? "border border-[#DCE5EF] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#ECFDF5]"
                    : "bg-[#047857] text-white hover:bg-[#065F46]"
                }`}
              >
                Watchlist
              </Link>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3 border-t border-[#DCE5EF] pt-4">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-4 text-sm font-medium text-[#0F172A] hover:bg-[#ECFDF5]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Log out
            </button>
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 text-sm font-medium text-[#DC2626] hover:bg-[#DC2626]/20"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete my data &amp; account
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold text-[#0F172A]">
            <KeyRound className="h-5 w-5 text-[#047857]" aria-hidden="true" />
            Update Password
          </h2>
          <form onSubmit={handleChangePassword} className="mt-4 grid gap-3 sm:grid-cols-2">
            <input
              type="password"
              value={currPw}
              onChange={(e) => setCurrPw(e.target.value)}
              placeholder="Current password"
              aria-label="Current password"
              required
              className="h-11 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3.5 text-sm text-[#0F172A]"
            />
            <input
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="New password (10+ chars, letter + digit)"
              aria-label="New password"
              required
              className="h-11 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3.5 text-sm text-[#0F172A]"
            />
            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="h-11 rounded-xl border border-[#DCE5EF] bg-[#ECFDF5] px-5 text-sm font-semibold text-[#0F172A] hover:border-[#047857]"
              >
                Update Password
              </button>
              {pwMsg && (
                <span className="text-xs text-[#0369A1]" role="status">
                  {pwMsg}
                </span>
              )}
            </div>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-6">
        <h1 className="text-2xl font-bold text-[#0F172A]">Sign in to Naradmuni.ai</h1>
        <p className="mt-1 text-sm text-[#475569]">
          Sign in with your Owner/Admin ID or personal account to manage your
          watchlist and saved settings.
        </p>

        {serverError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-3 text-sm text-[#DC2626]"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-[#475569]">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              {...register("email")}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3.5 text-sm text-[#0F172A]"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="login-pw" className="block text-xs font-medium text-[#475569]">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="login-pw"
                type={showPw ? "text" : "password"}
                autoComplete="current-password"
                {...register("password")}
                className="h-11 w-full rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] pl-3.5 pr-11 text-sm text-[#0F172A]"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#475569] hover:bg-[#ECFDF5]"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="mt-1 text-xs text-[#DC2626]">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="h-11 w-full rounded-xl bg-[#047857] text-sm font-semibold text-white transition hover:brightness-105 disabled:opacity-50"
          >
            {isSubmitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#475569]">
          New here?{" "}
          <Link href="/register" className="text-[#0369A1] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff } from "lucide-react";

import { registerAccount } from "@/lib/api";
import { registerSchema, type RegisterFormValues } from "@/lib/schemas";

export default function RegisterPage() {
  const router = useRouter();
  const [showPw, setShowPw] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { accepted_terms: false },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      await registerAccount(values);
      router.push("/watchlist");
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : "Account could not be created. Please check your details."
      );
    }
  };

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-6">
        <h1 className="text-2xl font-bold text-[#0F172A]">Create an account</h1>
        <p className="mt-1 text-sm text-[#475569]">
          Save your watchlist and optionally enroll your voice for Hello Narad.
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
            <label htmlFor="reg-email" className="block text-xs font-medium text-[#475569]">
              Email address
            </label>
            <input
              id="reg-email"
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
            <label htmlFor="reg-pw" className="block text-xs font-medium text-[#475569]">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="reg-pw"
                type={showPw ? "text" : "password"}
                autoComplete="new-password"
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
            <p className="mt-1 text-[11px] text-[#475569]">
              Minimum 10 characters, including at least 1 letter and 1 number.
            </p>
            {errors.password && (
              <p className="mt-1 text-xs text-[#DC2626]">{errors.password.message}</p>
            )}
          </div>

          <div className="flex items-start gap-2.5 pt-1">
            <input
              id="reg-terms"
              type="checkbox"
              {...register("accepted_terms")}
              className="mt-1 h-4 w-4 rounded border-[#DCE5EF] bg-[#F8FAFC] accent-[#047857]"
            />
            <label htmlFor="reg-terms" className="text-xs leading-relaxed text-[#475569]">
              I agree to the{" "}
              <Link href="/terms" className="text-[#0369A1] hover:underline">
                Terms &amp; Conditions
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="text-[#0369A1] hover:underline">
                Privacy Policy
              </Link>
              , and understand Naradmuni.ai provides educational research signals only.
            </label>
          </div>
          {errors.accepted_terms && (
            <p className="text-xs text-[#DC2626]">{errors.accepted_terms.message}</p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="h-11 w-full rounded-xl bg-[#047857] text-sm font-semibold text-white transition hover:brightness-105 disabled:opacity-50"
          >
            {isSubmitting ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#475569]">
          Already have an account?{" "}
          <Link href="/login" className="text-[#0369A1] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

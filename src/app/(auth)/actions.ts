"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

// Only allow redirects to pages on this site, e.g. "/invite/abc".
async function safeNext(value: FormDataEntryValue | string | null | undefined): Promise<string> {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/projects";
}

async function siteOrigin(): Promise<string> {
  const h = await headers();
  return h.get("origin") ?? `http://${h.get("host") ?? "localhost:3000"}`;
}

export async function logIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email");
  const password = formData.get("password");
  if (!email || typeof password !== "string" || !password) {
    return { error: "Enter your email and password." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email or password is incorrect." };

  redirect(await safeNext(formData.get("next")));
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const fullName = text(formData, "full_name");
  const mobile = text(formData, "mobile");
  const companyName = text(formData, "company_name");
  const region = text(formData, "region");
  const email = text(formData, "email");
  const password = formData.get("password");

  if (!fullName || !companyName || !email) {
    return { error: "Fill in your name, company name and email." };
  }
  if (typeof password !== "string" || password.length < 8) {
    return { error: "Use a password with at least 8 characters." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // The database sign-up trigger reads these to create the profile and company.
      data: { full_name: fullName, mobile, company_name: companyName, region },
      emailRedirectTo: `${await siteOrigin()}/auth/confirm?next=/onboarding/team`,
    },
  });
  if (error) return { error: error.message };

  // With email confirmation on (production), there's no session until they click the link.
  if (!data.session) {
    return { message: "Check your email for a link to confirm your account." };
  }

  // Onboarding: invite the team (can be skipped).
  redirect("/onboarding/team");
}

export async function logOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email");
  if (!email) return { error: "Enter your email." };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/confirm?next=/reset-password`,
  });

  // Same message either way, so we don't reveal who has an account.
  return { message: "If there's an account for that email, we've sent a link to reset your password." };
}

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = formData.get("password");
  const confirm = formData.get("confirm_password");
  if (typeof password !== "string" || password.length < 8) {
    return { error: "Use a password with at least 8 characters." };
  }
  if (password !== confirm) return { error: "The passwords don't match." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };

  redirect("/projects");
}

// Placeholder for Microsoft and Google sign-in (a later stage).
// When built, this will call supabase.auth.signInWithOAuth({ provider: "azure" | "google" }).
export async function signInWithProvider(): Promise<FormState> {
  return { error: "Microsoft and Google sign-in are coming soon." };
}

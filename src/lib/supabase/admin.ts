import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

// Supabase client with the secret key. It skips RLS, so:
//  - only use it on the server
//  - only use it AFTER a normal, RLS-checked step has already proved the person
//    is allowed to do this (it must never be what decides permission)
export function createAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("Missing SUPABASE_SECRET_KEY. Add it to .env.local (see .env.example).");
  }
  return createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

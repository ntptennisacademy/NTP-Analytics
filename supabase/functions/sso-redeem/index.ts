import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.0";

function allowedOrigins() {
  const configured = [
    Deno.env.get("ANALYTICS_APP_URL"),
    ...(Deno.env.get("ANALYTICS_ALLOWED_ORIGINS") ?? "").split(","),
  ];
  return new Set([
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "https://ntp-analytics.netlify.app",
    ...configured.map(value => value?.trim().replace(/\/$/, "")).filter(Boolean) as string[],
  ]);
}

function corsFor(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins().has(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin ?? "https://ntp-analytics.netlify.app",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

const b64urlToBytes = (value: string) => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
};

async function sha256(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async request => {
  const cors = corsFor(request);
  if (!cors) return new Response("Origin not allowed", { status: 403 });
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, cors);

  try {
    const secret = Deno.env.get("SSO_SHARED_SECRET");
    if (!secret) return json({ error: "SSO is not configured" }, 503, cors);

    const { code } = await request.json().catch(() => ({ code: null }));
    if (typeof code !== "string" || code.length > 4096 || !code.includes(".")) {
      return json({ error: "Missing sign-in code" }, 400, cors);
    }

    const [body, signature, extra] = code.split(".");
    if (!body || !signature || extra) return json({ error: "Invalid sign-in link" }, 401, cors);
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify("HMAC", key, b64urlToBytes(signature), encoder.encode(body));
    if (!valid) return json({ error: "Invalid sign-in link" }, 401, cors);

    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(body))) as {
      email?: string;
      name?: string;
      exp?: number;
    };
    const now = Math.floor(Date.now() / 1000);
    if (!payload.email || !payload.exp || payload.exp < now || payload.exp > now + 15 * 60) {
      return json({ error: "That sign-in link expired — please tap the tile again" }, 401, cors);
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const email = payload.email.trim().toLowerCase();
    const { data: existingId, error: lookupError } = await admin.rpc("auth_user_id_by_email", { p_email: email });
    if (lookupError) return json({ error: "Could not look up your account" }, 500, cors);

    let userId = existingId as string | null;
    if (!userId) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        password: crypto.randomUUID() + crypto.randomUUID(),
        user_metadata: { full_name: payload.name ?? "", source: "ntp_superapp" },
      });
      userId = created?.user?.id ?? null;
      if (createError || !userId) {
        const { data: raced } = await admin.rpc("auth_user_id_by_email", { p_email: email });
        userId = raced as string | null;
        if (!userId) return json({ error: createError?.message ?? "Could not create account" }, 500, cors);
      }
    }

    const codeHash = await sha256(code);
    await admin.from("analytics_sso_redemptions").delete().lt("expires_at", new Date().toISOString());
    const { error: redemptionError } = await admin.from("analytics_sso_redemptions").insert({
      code_hash: codeHash,
      user_id: userId,
      expires_at: new Date(payload.exp * 1000).toISOString(),
    });
    if (redemptionError?.code === "23505") {
      return json({ error: "That sign-in link has already been used" }, 401, cors);
    }
    if (redemptionError) return json({ error: "Could not verify sign-in link" }, 500, cors);

    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkError || !link?.properties?.hashed_token) {
      return json({ error: linkError?.message ?? "Could not start session" }, 500, cors);
    }

    return json({ token_hash: link.properties.hashed_token, email }, 200, cors);
  } catch (error) {
    console.error(error);
    return json({ error: "Unexpected sign-in error" }, 500, cors);
  }
});

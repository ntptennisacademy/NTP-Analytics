import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.0";
import {
  corsFor,
  enforceRateLimit,
  json,
  publicErrorResponse,
  readJsonObject,
  requestIp,
  serviceKey,
  sha256,
  writeAudit,
} from "../_shared/security.ts";

const b64urlToBytes = (value: string) => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
};

Deno.serve(async request => {
  const requestId = crypto.randomUUID();
  const cors = corsFor(request);
  if (!cors) return new Response("Origin not allowed", { status: 403 });
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  const respond = (body: unknown, status: number) => json(body, status, cors, requestId);
  if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const secret = Deno.env.get("SSO_SHARED_SECRET");
    if (!secret) return respond({ error: "Single sign-on is temporarily unavailable." }, 503);
    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      serviceKey(),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    await enforceRateLimit(
      admin,
      `sso:${secret}:${requestIp(request)}`,
      "sso.redeem",
      10,
      10 * 60,
    );

    const requestBody = await readJsonObject(request, 8192);
    const code = requestBody.code;
    if (typeof code !== "string" || code.length > 4096 || !code.includes(".")) {
      return respond({ error: "Missing sign-in code" }, 400);
    }

    const [body, signature, extra] = code.split(".");
    if (!body || !signature || extra) return respond({ error: "Invalid sign-in link" }, 401);
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    let valid = false;
    try {
      valid = await crypto.subtle.verify("HMAC", key, b64urlToBytes(signature), encoder.encode(body));
    } catch {
      return respond({ error: "Invalid sign-in link" }, 401);
    }
    if (!valid) return respond({ error: "Invalid sign-in link" }, 401);

    let payload: { email?: string; name?: string; exp?: number };
    try {
      payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(body)));
    } catch {
      return respond({ error: "Invalid sign-in link" }, 401);
    }
    const now = Math.floor(Date.now() / 1000);
    if (!payload.email || !payload.exp || payload.exp < now || payload.exp > now + 15 * 60) {
      return respond({ error: "That sign-in link expired — please tap the tile again" }, 401);
    }

    const email = payload.email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return respond({ error: "Invalid sign-in link" }, 401);
    }
    const displayName = String(payload.name ?? "")
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .trim()
      .slice(0, 100);
    const { data: existingId, error: lookupError } = await admin.rpc("auth_user_id_by_email", { p_email: email });
    if (lookupError) throw lookupError;

    let userId = existingId as string | null;
    if (!userId) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        password: crypto.randomUUID() + crypto.randomUUID(),
        user_metadata: { full_name: displayName, source: "ntp_superapp" },
      });
      userId = created?.user?.id ?? null;
      if (createError || !userId) {
        const { data: raced } = await admin.rpc("auth_user_id_by_email", { p_email: email });
        userId = raced as string | null;
        if (!userId) throw createError ?? new Error("Could not create account");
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
      return respond({ error: "That sign-in link has already been used" }, 401);
    }
    if (redemptionError) throw redemptionError;

    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkError || !link?.properties?.hashed_token) {
      throw linkError ?? new Error("Could not start session");
    }

    await writeAudit(admin, {
      actorUserId: userId,
      action: "sso.redeemed",
      targetType: "account",
      targetId: userId,
      requestId,
    });
    return respond({ token_hash: link.properties.hashed_token, email }, 200);
  } catch (error) {
    return publicErrorResponse(error, cors, requestId, "The sign-in service could not complete this request. Please try again.");
  }
});

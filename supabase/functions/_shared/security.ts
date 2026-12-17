import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.0";

const DEFAULT_APP_ORIGIN = "https://ntp-analytics.pages.dev";

export class PublicRequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function serviceKey() {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, unknown>;
      if (typeof parsed.default === "string" && parsed.default) return parsed.default;
    } catch {
      // Fall through to the legacy secret provided by the Edge runtime.
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

function allowedOrigins() {
  const configured = [
    Deno.env.get("ANALYTICS_APP_URL"),
    ...(Deno.env.get("ANALYTICS_ALLOWED_ORIGINS") ?? "").split(","),
  ];
  return new Set([
    DEFAULT_APP_ORIGIN,
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    ...configured
      .map(value => value?.trim().replace(/\/$/, ""))
      .filter((value): value is string => Boolean(value)),
  ]);
}

export function corsFor(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins().has(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin ?? DEFAULT_APP_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Expose-Headers": "X-Request-ID, Retry-After",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
  };
}

export function json(
  body: unknown,
  status: number,
  headers: Record<string, string>,
  requestId: string,
  extraHeaders: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      ...extraHeaders,
      "Content-Type": "application/json",
      "X-Request-ID": requestId,
    },
  });
}

export function publicErrorResponse(
  error: unknown,
  headers: Record<string, string>,
  requestId: string,
  fallback: string,
) {
  if (error instanceof PublicRequestError) {
    return json({ error: error.message, requestId }, error.status, headers, requestId);
  }
  console.error("Edge Function request failed", {
    requestId,
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  return json({ error: fallback, requestId }, 500, headers, requestId);
}

export async function readJsonObject(request: Request, maximumBytes = 32768) {
  const declaredLength = Number(request.headers.get("Content-Length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    throw new PublicRequestError(413, "The request is too large.");
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > maximumBytes) {
    throw new PublicRequestError(413, "The request is too large.");
  }
  let value: unknown;
  try {
    value = raw ? JSON.parse(raw) : {};
  } catch {
    throw new PublicRequestError(400, "The request body is invalid.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PublicRequestError(400, "The request body is invalid.");
  }
  return value as Record<string, unknown>;
}

export async function sha256(value: string) {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
  return Array.from(digest)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function requestIp(request: Request) {
  return request.headers.get("cf-connecting-ip")
    ?? request.headers.get("x-real-ip")
    ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? "unknown";
}

export async function enforceRateLimit(
  admin: SupabaseClient,
  actor: string,
  action: string,
  limit: number,
  windowSeconds: number,
) {
  const actorHash = await sha256(actor);
  const { data, error } = await admin.rpc("analytics_consume_rate_limit", {
    p_actor_hash: actorHash,
    p_action: action,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw error;
  if (!data) {
    throw new PublicRequestError(429, "Too many requests. Please wait and try again.");
  }
}

export async function writeAudit(
  admin: SupabaseClient,
  entry: {
    actorUserId?: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    outcome?: "success" | "denied" | "failed";
    requestId: string;
    metadata?: Record<string, unknown>;
  },
) {
  const { error } = await admin.from("analytics_audit_log").insert({
    actor_user_id: entry.actorUserId ?? null,
    action: entry.action,
    target_type: entry.targetType ?? null,
    target_id: entry.targetId ?? null,
    outcome: entry.outcome ?? "success",
    request_id: entry.requestId,
    metadata: entry.metadata ?? {},
  });
  if (error) throw error;
}

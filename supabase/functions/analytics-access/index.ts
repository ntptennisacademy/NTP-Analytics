import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

function serviceKey() {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      return JSON.parse(keys).default as string;
    } catch {
      // Fall through to the legacy secret provided by the Edge runtime.
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

function normalizeCode(value: unknown) {
  return String(value ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const value = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
  return `NTP-${value.slice(0, 5)}-${value.slice(5)}`;
}

function randomReferralCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(7));
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

function normalizeReferralCode(value: unknown) {
  return String(value ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function codeHint(code: string) {
  const compact = normalizeCode(code);
  return compact.length <= 8
    ? `${compact.slice(0, 3)}…${compact.slice(-2)}`
    : `${compact.slice(0, 5)}…${compact.slice(-4)}`;
}

function membershipResponse(row: Record<string, unknown>) {
  return {
    plan: row.plan,
    status: row.status,
    provider: row.provider,
    currentPeriodEnd: row.current_period_end,
  };
}

function settingsResponse(row: Record<string, unknown>) {
  return {
    monthlyPriceSen: row.monthly_price_sen,
    yearlyPriceSen: row.yearly_price_sen,
    currency: row.currency,
    updatedAt: row.updated_at,
  };
}

async function getOrCreateReferralCode(
  admin: ReturnType<typeof createClient>,
  userId: string,
) {
  const { data: existing, error: existingError } = await admin
    .from("analytics_referral_codes").select("code").eq("user_id", userId).maybeSingle();
  if (existingError) throw existingError;
  if (existing?.code) return existing.code as string;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = randomReferralCode();
    const { error } = await admin.from("analytics_referral_codes").insert({ user_id: userId, code });
    if (!error) return code;
    if (error.code !== "23505") throw error;
    const { data: concurrent } = await admin.from("analytics_referral_codes")
      .select("code").eq("user_id", userId).maybeSingle();
    if (concurrent?.code) return concurrent.code as string;
  }
  throw new Error("Could not create a unique referral code. Please try again.");
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Sign in to continue." }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      serviceKey(),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return json({ error: "Your session could not be verified." }, 401);

    const body = await request.json().catch(() => ({}));
    const action = body.action;
    const { data: roleRow, error: roleError } = await admin.from("analytics_admins")
      .select("role").eq("user_id", user.id).maybeSingle();
    if (roleError) throw roleError;
    const isAdmin = roleRow?.role === "owner" || roleRow?.role === "admin";

    if (action === "overview") {
      const referralCode = await getOrCreateReferralCode(admin, user.id);
      const [settingsResult, referralCountResult, redemptionResult] = await Promise.all([
        admin.from("analytics_app_settings").select("*").eq("id", "membership").single(),
        admin.from("analytics_referral_redemptions")
          .select("*", { count: "exact", head: true }).eq("referrer_user_id", user.id),
        admin.from("analytics_referral_redemptions")
          .select("referee_user_id").eq("referee_user_id", user.id).maybeSingle(),
      ]);
      const { data: settings, error: settingsError } = settingsResult;
      if (settingsError) throw settingsError;

      const referral = {
        code: referralCode,
        successfulReferrals: referralCountResult.count ?? 0,
        rewardDays: (referralCountResult.count ?? 0) * 7,
        hasRedeemed: Boolean(redemptionResult.data),
      };

      if (!isAdmin) return json({ isAdmin: false, settings: settingsResponse(settings), referral });

      const { data: promos, error: promosError } = await admin.from("analytics_promo_codes")
        .select("id,code_hint,label,duration_days,max_redemptions,redemption_count,expires_at,active,created_at")
        .order("created_at", { ascending: false }).limit(100);
      if (promosError) throw promosError;
      return json({
        isAdmin: true,
        role: roleRow.role,
        settings: settingsResponse(settings),
        referral,
        promos: (promos ?? []).map(promo => ({
          id: promo.id,
          codeHint: promo.code_hint,
          label: promo.label,
          durationDays: promo.duration_days,
          maxRedemptions: promo.max_redemptions,
          redemptionCount: promo.redemption_count,
          expiresAt: promo.expires_at,
          active: promo.active,
          createdAt: promo.created_at,
        })),
      });
    }

    if (action === "redeem-referral") {
      if (!user.email_confirmed_at) {
        return json({ error: "Confirm your email before claiming a referral reward." }, 403);
      }
      const code = normalizeReferralCode(body.code);
      if (!/^[A-Z0-9]{7}$/.test(code)) {
        return json({ error: "Enter a valid NTP referral code." }, 400);
      }
      const { data, error } = await admin.rpc("analytics_redeem_referral", {
        p_referee_user_id: user.id,
        p_code: code,
      });
      if (error) return json({ error: error.message }, 400);
      const membership = Array.isArray(data) ? data[0] : data;
      if (!membership) throw new Error("The referral reward could not be applied.");
      return json({ membership: membershipResponse(membership) });
    }

    if (action === "redeem") {
      const normalized = normalizeCode(body.code);
      if (normalized.length < 6 || normalized.length > 64) {
        return json({ error: "Enter a valid promotion code." }, 400);
      }
      const { data, error } = await admin.rpc("analytics_redeem_promo", {
        p_user_id: user.id,
        p_code_hash: await sha256(normalized),
      });
      if (error) return json({ error: error.message }, 400);
      const membership = Array.isArray(data) ? data[0] : data;
      if (!membership) throw new Error("The membership could not be updated.");
      return json({ membership: membershipResponse(membership) });
    }

    if (!isAdmin) return json({ error: "Owner or admin access is required." }, 403);

    if (action === "save-settings") {
      const monthlyPriceSen = Number(body.monthlyPriceSen);
      const yearlyPriceSen = Number(body.yearlyPriceSen);
      if (!Number.isInteger(monthlyPriceSen) || monthlyPriceSen < 100 || monthlyPriceSen > 1000000
        || !Number.isInteger(yearlyPriceSen) || yearlyPriceSen < 100 || yearlyPriceSen > 10000000) {
        return json({ error: "Enter valid prices of at least RM1." }, 400);
      }
      const { data, error } = await admin.from("analytics_app_settings").update({
        monthly_price_sen: monthlyPriceSen,
        yearly_price_sen: yearlyPriceSen,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      }).eq("id", "membership").select("*").single();
      if (error) throw error;
      return json({ settings: settingsResponse(data) });
    }

    if (action === "create-promo") {
      const suppliedCode = String(body.code ?? "").trim();
      const code = suppliedCode || randomCode();
      const normalized = normalizeCode(code);
      const durationDays = Number(body.durationDays);
      const maximum = body.maxRedemptions === null || body.maxRedemptions === ""
        ? null : Number(body.maxRedemptions);
      const label = String(body.label ?? "").trim();
      const expiresAt = body.expiresAt ? new Date(String(body.expiresAt)) : null;

      if (normalized.length < 8 || normalized.length > 64) {
        return json({ error: "Promotion codes must contain 8 to 64 letters or numbers." }, 400);
      }
      if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
        return json({ error: "Membership duration must be between 1 and 3,650 days." }, 400);
      }
      if (maximum !== null && (!Number.isInteger(maximum) || maximum < 1 || maximum > 100000)) {
        return json({ error: "Maximum redemptions must be blank or between 1 and 100,000." }, 400);
      }
      if (label.length > 80) return json({ error: "Promotion name is too long." }, 400);
      if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now())) {
        return json({ error: "The promotion expiry must be in the future." }, 400);
      }

      const { data, error } = await admin.from("analytics_promo_codes").insert({
        code_hash: await sha256(normalized),
        code_hint: codeHint(code),
        label,
        duration_days: durationDays,
        max_redemptions: maximum,
        expires_at: expiresAt?.toISOString() ?? null,
        created_by: user.id,
      }).select("id,code_hint,label,duration_days,max_redemptions,redemption_count,expires_at,active,created_at").single();
      if (error) {
        if (error.code === "23505") return json({ error: "That promotion code already exists." }, 409);
        throw error;
      }
      return json({
        code: code.toUpperCase(),
        promo: {
          id: data.id,
          codeHint: data.code_hint,
          label: data.label,
          durationDays: data.duration_days,
          maxRedemptions: data.max_redemptions,
          redemptionCount: data.redemption_count,
          expiresAt: data.expires_at,
          active: data.active,
          createdAt: data.created_at,
        },
      });
    }

    if (action === "disable-promo") {
      const id = String(body.id ?? "");
      const { data, error } = await admin.from("analytics_promo_codes")
        .update({ active: false }).eq("id", id)
        .select("id").maybeSingle();
      if (error) throw error;
      if (!data) return json({ error: "Promotion code was not found." }, 404);
      return json({ success: true });
    }

    return json({ error: "Unknown access action." }, 400);
  } catch (error) {
    console.error(error);
    return json({ error: error instanceof Error ? error.message : "Unexpected access error." }, 500);
  }
});

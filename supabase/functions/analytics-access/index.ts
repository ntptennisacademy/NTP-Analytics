import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.0";
import {
  corsFor,
  enforceRateLimit,
  json,
  publicErrorResponse,
  readJsonObject,
  serviceKey,
  sha256,
  writeAudit,
} from "../_shared/security.ts";

function normalizeCode(value: unknown) {
  return String(value ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const value = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
  return `NTP-${value.slice(0, 5)}-${value.slice(5)}`;
}

const referralErrors = new Set([
  "This referral code is invalid.",
  "You cannot redeem your own referral code.",
  "This account has already used a referral code.",
  "Referral exchanges between the same two accounts are not allowed.",
]);

const promotionErrors = new Set([
  "This promotion code is invalid.",
  "This promotion code is no longer active.",
  "This promotion code has expired.",
  "This promotion code has reached its redemption limit.",
  "This account has already redeemed this promotion code.",
]);

function allowedBusinessError(error: { message?: string }, allowed: Set<string>, fallback: string) {
  return error.message && allowed.has(error.message) ? error.message : fallback;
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

function campaignResponse(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    imagePath: row.image_path,
    imageAlt: row.image_alt,
    ctaLabel: row.cta_label,
    ctaUrl: row.cta_url,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    active: row.active,
    createdAt: row.created_at,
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
  const requestId = crypto.randomUUID();
  const cors = corsFor(request);
  if (!cors) return new Response("Origin not allowed", { status: 403 });
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  const respond = (body: unknown, status = 200) => json(body, status, cors, requestId);
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  try {
    const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return respond({ error: "Sign in to continue." }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      serviceKey(),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return respond({ error: "Your session could not be verified." }, 401);

    const body = await readJsonObject(request);
    const action = typeof body.action === "string" ? body.action : "";
    if (!/^[a-z-]{1,40}$/.test(action)) {
      return respond({ error: "The requested action is invalid." }, 400);
    }
    const readActions = new Set(["active-campaign", "overview"]);
    const redemptionActions = new Set(["redeem", "redeem-referral"]);
    const [limit, windowSeconds] = readActions.has(action)
      ? [120, 60]
      : redemptionActions.has(action)
        ? [5, 15 * 60]
        : [30, 10 * 60];
    await enforceRateLimit(admin, `analytics-user:${user.id}`, `analytics.${action}`, limit, windowSeconds);

    const { data: roleRow, error: roleError } = await admin.from("analytics_admins")
      .select("role").eq("user_id", user.id).maybeSingle();
    if (roleError) throw roleError;
    const isAdmin = roleRow?.role === "owner" || roleRow?.role === "admin";

    if (action === "active-campaign") {
      const now = new Date().toISOString();
      const { data, error } = await admin.from("analytics_campaigns")
        .select("id,title,message,image_path,image_alt,cta_label,cta_url,starts_at,ends_at,active,created_at,updated_at")
        .eq("active", true)
        .lte("starts_at", now)
        .or(`ends_at.is.null,ends_at.gt.${now}`)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return respond({ campaign: data ? campaignResponse(data) : null });
    }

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

      if (!isAdmin) return respond({ isAdmin: false, settings: settingsResponse(settings), referral });

      const [promosResult, campaignsResult] = await Promise.all([
        admin.from("analytics_promo_codes")
          .select("id,code_hint,label,duration_days,max_redemptions,redemption_count,expires_at,active,created_at")
          .order("created_at", { ascending: false }).limit(100),
        admin.from("analytics_campaigns")
          .select("id,title,message,image_path,image_alt,cta_label,cta_url,starts_at,ends_at,active,created_at,updated_at")
          .order("updated_at", { ascending: false }).limit(50),
      ]);
      if (promosResult.error) throw promosResult.error;
      if (campaignsResult.error) throw campaignsResult.error;
      return respond({
        isAdmin: true,
        role: roleRow.role,
        settings: settingsResponse(settings),
        referral,
        promos: (promosResult.data ?? []).map(promo => ({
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
        campaigns: (campaignsResult.data ?? []).map(campaignResponse),
      });
    }

    if (action === "redeem-referral") {
      if (!user.email_confirmed_at) {
        return respond({ error: "Confirm your email before claiming a referral reward." }, 403);
      }
      const code = normalizeReferralCode(body.code);
      if (!/^[A-Z0-9]{7}$/.test(code)) {
        return respond({ error: "Enter a valid referral code." }, 400);
      }
      const { data, error } = await admin.rpc("analytics_redeem_referral", {
        p_referee_user_id: user.id,
        p_code: code,
      });
      if (error) {
        return respond({ error: allowedBusinessError(error, referralErrors, "That referral code could not be redeemed.") }, 400);
      }
      const membership = Array.isArray(data) ? data[0] : data;
      if (!membership) throw new Error("The referral reward could not be applied.");
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "referral.redeemed",
        targetType: "membership",
        targetId: user.id,
        requestId,
      });
      return respond({ membership: membershipResponse(membership) });
    }

    if (action === "redeem") {
      const normalized = normalizeCode(body.code);
      if (normalized.length < 6 || normalized.length > 64) {
        return respond({ error: "Enter a valid promotion code." }, 400);
      }
      const { data, error } = await admin.rpc("analytics_redeem_promo", {
        p_user_id: user.id,
        p_code_hash: await sha256(normalized),
      });
      if (error) {
        return respond({ error: allowedBusinessError(error, promotionErrors, "That promotion code could not be redeemed.") }, 400);
      }
      const membership = Array.isArray(data) ? data[0] : data;
      if (!membership) throw new Error("The membership could not be updated.");
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "promotion.redeemed",
        targetType: "membership",
        targetId: user.id,
        requestId,
      });
      return respond({ membership: membershipResponse(membership) });
    }

    if (!isAdmin) {
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "admin.denied",
        outcome: "denied",
        requestId,
        metadata: { requestedAction: action },
      });
      return respond({ error: "Owner or admin access is required." }, 403);
    }

    if (action === "save-settings") {
      const monthlyPriceSen = Number(body.monthlyPriceSen);
      const yearlyPriceSen = Number(body.yearlyPriceSen);
      if (!Number.isInteger(monthlyPriceSen) || monthlyPriceSen < 100 || monthlyPriceSen > 1000000
        || !Number.isInteger(yearlyPriceSen) || yearlyPriceSen < 100 || yearlyPriceSen > 10000000) {
        return respond({ error: "Enter valid prices of at least RM1." }, 400);
      }
      const { data, error } = await admin.from("analytics_app_settings").update({
        monthly_price_sen: monthlyPriceSen,
        yearly_price_sen: yearlyPriceSen,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      }).eq("id", "membership").select("*").single();
      if (error) throw error;
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "settings.updated",
        targetType: "membership-settings",
        targetId: "membership",
        requestId,
        metadata: { monthlyPriceSen, yearlyPriceSen },
      });
      return respond({ settings: settingsResponse(data) });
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
        return respond({ error: "Promotion codes must contain 8 to 64 letters or numbers." }, 400);
      }
      if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
        return respond({ error: "Membership duration must be between 1 and 3,650 days." }, 400);
      }
      if (maximum !== null && (!Number.isInteger(maximum) || maximum < 1 || maximum > 100000)) {
        return respond({ error: "Maximum redemptions must be blank or between 1 and 100,000." }, 400);
      }
      if (label.length > 80) return respond({ error: "Promotion name is too long." }, 400);
      if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now())) {
        return respond({ error: "The promotion expiry must be in the future." }, 400);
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
        if (error.code === "23505") return respond({ error: "That promotion code already exists." }, 409);
        throw error;
      }
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "promotion.created",
        targetType: "promotion",
        targetId: data.id,
        requestId,
        metadata: { durationDays, maxRedemptions: maximum, hasExpiry: Boolean(expiresAt) },
      });
      return respond({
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
      if (!data) return respond({ error: "Promotion code was not found." }, 404);
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "promotion.disabled",
        targetType: "promotion",
        targetId: id,
        requestId,
      });
      return respond({ success: true });
    }

    if (action === "save-campaign") {
      const id = body.id ? String(body.id) : null;
      const title = String(body.title ?? "").trim();
      const message = String(body.message ?? "").trim();
      const imagePath = String(body.imagePath ?? "").trim() || null;
      const imageAlt = String(body.imageAlt ?? "").trim() || null;
      const ctaLabel = String(body.ctaLabel ?? "").trim() || null;
      const ctaUrl = String(body.ctaUrl ?? "").trim() || null;
      const startsAt = body.startsAt ? new Date(String(body.startsAt)) : new Date();
      const endsAt = body.endsAt ? new Date(String(body.endsAt)) : null;
      const active = body.active === true;

      if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        return respond({ error: "The campaign ID is invalid." }, 400);
      }
      if (!title || title.length > 80) {
        return respond({ error: "Campaign titles must contain 1 to 80 characters." }, 400);
      }
      if (!message || message.length > 500) {
        return respond({ error: "Campaign messages must contain 1 to 500 characters." }, 400);
      }
      if ((imagePath === null) !== (imageAlt === null)) {
        return respond({ error: "Add alt text for the campaign image, or remove the image." }, 400);
      }
      if (imagePath && !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(imagePath)) {
        return respond({ error: "The campaign image path is invalid." }, 400);
      }
      if (imageAlt && imageAlt.length > 150) {
        return respond({ error: "Campaign image alt text must be 150 characters or fewer." }, 400);
      }
      if ((ctaLabel === null) !== (ctaUrl === null)) {
        return respond({ error: "Add both a button label and an HTTPS link, or leave both blank." }, 400);
      }
      if (ctaLabel && ctaLabel.length > 40) {
        return respond({ error: "Campaign button labels must be 40 characters or fewer." }, 400);
      }
      if (ctaUrl) {
        try {
          const parsed = new URL(ctaUrl);
          if (parsed.protocol !== "https:") throw new Error("HTTPS is required.");
        } catch {
          return respond({ error: "Campaign links must be valid HTTPS URLs." }, 400);
        }
      }
      if (Number.isNaN(startsAt.getTime())) return respond({ error: "The campaign start time is invalid." }, 400);
      if (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt)) {
        return respond({ error: "The campaign end time must be after its start time." }, 400);
      }

      if (active) {
        const { error } = await admin.from("analytics_campaigns").update({
          active: false,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        }).eq("active", true);
        if (error) throw error;
      }

      const values = {
        title,
        message,
        image_path: imagePath,
        image_alt: imageAlt,
        cta_label: ctaLabel,
        cta_url: ctaUrl,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt?.toISOString() ?? null,
        active,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      };
      const query = id
        ? admin.from("analytics_campaigns").update(values).eq("id", id)
        : admin.from("analytics_campaigns").insert({ ...values, created_by: user.id });
      const { data, error } = await query
        .select("id,title,message,image_path,image_alt,cta_label,cta_url,starts_at,ends_at,active,created_at,updated_at")
        .maybeSingle();
      if (error) throw error;
      if (!data) return respond({ error: "Campaign not found." }, 404);
      await writeAudit(admin, {
        actorUserId: user.id,
        action: id ? "campaign.updated" : "campaign.created",
        targetType: "campaign",
        targetId: data.id,
        requestId,
        metadata: { active, hasImage: Boolean(imagePath), hasCta: Boolean(ctaUrl) },
      });
      return respond({ campaign: campaignResponse(data) });
    }

    if (action === "set-campaign-active") {
      const id = String(body.id ?? "");
      const active = body.active === true;
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        return respond({ error: "The campaign ID is invalid." }, 400);
      }
      if (active) {
        const { error } = await admin.from("analytics_campaigns").update({
          active: false,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        }).eq("active", true);
        if (error) throw error;
      }
      const { data, error } = await admin.from("analytics_campaigns").update({
        active,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      }).eq("id", id)
        .select("id,title,message,image_path,image_alt,cta_label,cta_url,starts_at,ends_at,active,created_at,updated_at")
        .maybeSingle();
      if (error) throw error;
      if (!data) return respond({ error: "Campaign not found." }, 404);
      await writeAudit(admin, {
        actorUserId: user.id,
        action: active ? "campaign.activated" : "campaign.paused",
        targetType: "campaign",
        targetId: data.id,
        requestId,
      });
      return respond({ campaign: campaignResponse(data) });
    }

    return respond({ error: "Unknown access action." }, 400);
  } catch (error) {
    return publicErrorResponse(error, cors, requestId, "The account service could not complete this request. Please try again.");
  }
});

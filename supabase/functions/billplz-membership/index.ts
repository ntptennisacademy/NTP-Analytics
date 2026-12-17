import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.0";
import {
  corsFor,
  enforceRateLimit,
  json,
  publicErrorResponse,
  readJsonObject,
  serviceKey,
  writeAudit,
} from "../_shared/security.ts";

function membershipResponse(row: Record<string, unknown>) {
  return {
    plan: row.plan,
    status: row.status,
    provider: row.provider,
    currentPeriodEnd: row.current_period_end,
  };
}

type BillingInterval = "month" | "year";
const CURRENT_TERMS_VERSION = "2026-10-15";
const CURRENT_PRIVACY_VERSION = "2026-10-15";

function addMembershipPeriod(start: Date, interval: BillingInterval) {
  const result = new Date(start);
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + (interval === "year" ? 12 : 1));
  const finalDay = new Date(Date.UTC(
    result.getUTCFullYear(),
    result.getUTCMonth() + 1,
    0,
  )).getUTCDate();
  result.setUTCDate(Math.min(originalDay, finalDay));
  return result;
}

Deno.serve(async (request: Request) => {
  const requestId = crypto.randomUUID();
  const cors = corsFor(request);
  if (!cors) return new Response("Origin not allowed", { status: 403 });
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  const respond = (body: unknown, status = 200) => json(body, status, cors, requestId);
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  try {
    const authorization = request.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return respond({ error: "Sign in before managing membership." }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      serviceKey(),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return respond({ error: "Your session could not be verified." }, 401);

    const body = await readJsonObject(request, 16384);
    const action = typeof body.action === "string" ? body.action : "";
    if (!/^[a-z-]{1,40}$/.test(action)) {
      return respond({ error: "The requested action is invalid." }, 400);
    }
    const rateLimit = action === "create-checkout" ? 5 : 10;
    await enforceRateLimit(
      admin,
      `membership-user:${user.id}`,
      `membership.${action}`,
      rateLimit,
      15 * 60,
    );

    const configuredMode = Deno.env.get("BILLPLZ_MODE");
    if (configuredMode !== "demo" && configuredMode !== "sandbox" && configuredMode !== "production") {
      return respond({ error: "Membership payments are not configured." }, 503);
    }
    const mode = configuredMode;

    if (action === "create-checkout") {
      const billingInterval = body.billingInterval as BillingInterval;
      if (billingInterval !== "month" && billingInterval !== "year") {
        return respond({ error: "Choose a monthly or yearly membership." }, 400);
      }
      const legalAcceptance = body.legalAcceptance as Record<string, unknown> | undefined;
      if (
        legalAcceptance?.accepted !== true ||
        legalAcceptance.termsVersion !== CURRENT_TERMS_VERSION ||
        legalAcceptance.privacyVersion !== CURRENT_PRIVACY_VERSION
      ) {
        return respond({ error: "Please review and accept the current Terms and Privacy Notice." }, 400);
      }
      const { data: acceptance, error: acceptanceError } = await admin
        .from("analytics_legal_acceptances")
        .insert({
          user_id: user.id,
          terms_version: CURRENT_TERMS_VERSION,
          privacy_version: CURRENT_PRIVACY_VERSION,
          context: "membership_checkout",
        })
        .select("id")
        .single();
      if (acceptanceError) throw acceptanceError;
      const { data: settings, error: settingsError } = await admin
        .from("analytics_app_settings")
        .select("monthly_price_sen,yearly_price_sen,currency")
        .eq("id", "membership")
        .single();
      if (settingsError) throw settingsError;
      const offer = {
        amount: billingInterval === "year"
          ? settings.yearly_price_sen
          : settings.monthly_price_sen,
        description: billingInterval === "year"
          ? "NTP Analytics Member - 1 year"
          : "NTP Analytics Member - 1 month",
      };

      if (mode === "demo") {
        const providerBillId = `demo_${crypto.randomUUID()}`;
        const { data: payment, error } = await admin.from("analytics_payment_events").insert({
          user_id: user.id,
          provider: "billplz_demo",
          provider_bill_id: providerBillId,
          amount: offer.amount,
          currency: "MYR",
          status: "pending",
          metadata: {
            mode: "demo",
            billing_interval: billingInterval,
            description: offer.description,
            legal_acceptance_id: acceptance.id,
          },
        }).select("id").single();
        if (error) throw error;
        await writeAudit(admin, {
          actorUserId: user.id,
          action: "checkout.demo-created",
          targetType: "payment",
          targetId: payment.id,
          requestId,
          metadata: { billingInterval, amount: offer.amount },
        });
        return respond({
          mode,
          checkout: {
            id: payment.id,
            amount: offer.amount,
            currency: "MYR",
            description: offer.description,
            billingInterval,
          },
        });
      }

      const secretKey = Deno.env.get("BILLPLZ_SECRET_KEY");
      const collectionId = Deno.env.get("BILLPLZ_COLLECTION_ID");
      const appUrl = Deno.env.get("ANALYTICS_APP_URL");
      if (!secretKey || !collectionId || !appUrl) {
        return respond({ error: "Membership payments are temporarily unavailable." }, 503);
      }

      const baseUrl = mode === "sandbox"
        ? "https://www.billplz-sandbox.com"
        : "https://www.billplz.com";
      let appOrigin: string;
      try {
        const parsedAppUrl = new URL(appUrl);
        if (mode === "production" && parsedAppUrl.protocol !== "https:") {
          throw new Error("Production redirects require HTTPS.");
        }
        if (!["https:", "http:"].includes(parsedAppUrl.protocol)) throw new Error("Invalid protocol.");
        appOrigin = parsedAppUrl.origin;
      } catch {
        throw new Error("ANALYTICS_APP_URL is invalid.");
      }
      const memberName = String(user.user_metadata?.full_name ?? user.email?.split("@")[0] ?? "NTP Member")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .trim()
        .slice(0, 80) || "NTP Member";
      const params = new URLSearchParams({
        collection_id: collectionId,
        email: user.email ?? "",
        name: memberName,
        amount: String(offer.amount),
        description: offer.description,
        callback_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/billplz-webhook`,
        redirect_url: `${appOrigin}/?membership=return`,
        deliver: "false",
        reference_1_label: "User ID",
        reference_1: user.id,
        reference_2_label: "Membership",
        reference_2: billingInterval,
      });
      const billResponse = await fetch(`${baseUrl}/api/v3/bills`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${secretKey}:`)}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params,
      });
      const bill = await billResponse.json().catch(() => null);
      if (!billResponse.ok || !bill.id || !bill.url) {
        console.error("Billplz bill creation failed", { requestId, status: billResponse.status });
        return respond({ error: "The payment provider could not start checkout. Please try again." }, 502);
      }
      const checkoutUrl = new URL(String(bill.url));
      const expectedHost = mode === "sandbox" ? "www.billplz-sandbox.com" : "www.billplz.com";
      if (checkoutUrl.protocol !== "https:" || checkoutUrl.hostname !== expectedHost) {
        throw new Error("Billplz returned an unexpected checkout URL.");
      }
      const { error: insertError } = await admin.from("analytics_payment_events").insert({
        user_id: user.id,
        provider: "billplz",
        provider_bill_id: bill.id,
        checkout_url: checkoutUrl.toString(),
        amount: offer.amount,
        currency: "MYR",
        status: "pending",
        metadata: {
          mode,
          billing_interval: billingInterval,
          description: offer.description,
          legal_acceptance_id: acceptance.id,
        },
      });
      if (insertError) throw insertError;
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "checkout.created",
        targetType: "payment",
        targetId: String(bill.id),
        requestId,
        metadata: { billingInterval, amount: offer.amount, mode },
      });
      return respond({ mode, url: checkoutUrl.toString() });
    }

    if (action === "complete-demo-payment") {
      if (mode !== "demo") return respond({ error: "Demo payment completion is disabled." }, 403);
      const paymentId = String(body.paymentId ?? "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(paymentId)) {
        return respond({ error: "The demo bill is invalid." }, 400);
      }
      const { data: payment, error: paymentError } = await admin
        .from("analytics_payment_events")
        .select("id,status,provider,metadata")
        .eq("id", paymentId)
        .eq("user_id", user.id)
        .eq("provider", "billplz_demo")
        .maybeSingle();
      if (paymentError) throw paymentError;
      if (!payment) return respond({ error: "Demo bill was not found." }, 404);

      const billingInterval = payment.metadata?.billing_interval === "year" ? "year" : "month";
      const now = new Date();
      const periodEnd = addMembershipPeriod(now, billingInterval);
      const { data: subscription, error: subscriptionError } = await admin
        .from("analytics_subscriptions")
        .upsert({
          user_id: user.id,
          plan: "member",
          status: "active",
          provider: "billplz_demo",
          provider_bill_id: paymentId,
          current_period_start: now.toISOString(),
          current_period_end: periodEnd.toISOString(),
          updated_at: now.toISOString(),
        }, { onConflict: "user_id" })
        .select("plan,status,provider,current_period_end")
        .single();
      if (subscriptionError) throw subscriptionError;

      if (payment.status !== "paid") {
        const { error: updateError } = await admin.from("analytics_payment_events").update({
          status: "paid",
          paid_at: now.toISOString(),
          updated_at: now.toISOString(),
        }).eq("id", payment.id).eq("status", "pending");
        if (updateError) throw updateError;
      }
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "checkout.demo-completed",
        targetType: "payment",
        targetId: payment.id,
        requestId,
        metadata: { billingInterval },
      });
      return respond({ membership: membershipResponse(subscription) });
    }

    if (action === "reset-demo-membership") {
      if (mode !== "demo") return respond({ error: "Demo membership reset is disabled." }, 403);
      const { data: current, error: currentError } = await admin.from("analytics_subscriptions")
        .select("provider").eq("user_id", user.id).maybeSingle();
      if (currentError) throw currentError;
      if (current?.provider === "billplz") {
        return respond({ error: "A real membership cannot be reset from the demo." }, 403);
      }
      const now = new Date().toISOString();
      const { data: subscription, error } = await admin.from("analytics_subscriptions").upsert({
        user_id: user.id,
        plan: "free",
        status: "inactive",
        provider: null,
        provider_bill_id: null,
        current_period_start: null,
        current_period_end: null,
        updated_at: now,
      }, { onConflict: "user_id" }).select("plan,status,provider,current_period_end").single();
      if (error) throw error;
      await writeAudit(admin, {
        actorUserId: user.id,
        action: "membership.demo-reset",
        targetType: "membership",
        targetId: user.id,
        requestId,
      });
      return respond({ membership: membershipResponse(subscription) });
    }

    return respond({ error: "Unknown membership action." }, 400);
  } catch (error) {
    return publicErrorResponse(error, cors, requestId, "The membership service could not complete this request. Please try again.");
  }
});

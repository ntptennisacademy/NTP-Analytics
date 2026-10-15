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
  if (keys) return JSON.parse(keys).default as string;
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

function membershipResponse(row: Record<string, unknown>) {
  return {
    plan: row.plan,
    status: row.status,
    provider: row.provider,
    currentPeriodEnd: row.current_period_end,
  };
}

type BillingInterval = "month" | "year";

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
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const authorization = request.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Sign in before managing membership." }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      serviceKey(),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return json({ error: "Your session could not be verified." }, 401);

    const body = await request.json().catch(() => ({}));
    const action = body.action;
    const configuredMode = Deno.env.get("BILLPLZ_MODE");
    if (configuredMode !== "demo" && configuredMode !== "sandbox" && configuredMode !== "production") {
      return json({ error: "Membership payments are not configured." }, 503);
    }
    const mode = configuredMode;

    if (action === "create-checkout") {
      const billingInterval = body.billingInterval as BillingInterval;
      if (billingInterval !== "month" && billingInterval !== "year") {
        return json({ error: "Choose a monthly or yearly membership." }, 400);
      }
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
          },
        }).select("id").single();
        if (error) throw error;
        return json({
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
        return json({ error: "Billplz server secrets are not configured." }, 503);
      }

      const baseUrl = mode === "sandbox"
        ? "https://www.billplz-sandbox.com"
        : "https://www.billplz.com";
      const params = new URLSearchParams({
        collection_id: collectionId,
        email: user.email ?? "",
        name: String(user.user_metadata?.full_name ?? user.email?.split("@")[0] ?? "NTP Member"),
        amount: String(offer.amount),
        description: offer.description,
        callback_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/billplz-webhook`,
        redirect_url: `${appUrl.replace(/\/$/, "")}/?membership=return`,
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
      const bill = await billResponse.json();
      if (!billResponse.ok || !bill.id || !bill.url) {
        return json({ error: bill?.error?.message?.join?.(" ") ?? "Billplz could not create the bill." }, 502);
      }
      const { error: insertError } = await admin.from("analytics_payment_events").insert({
        user_id: user.id,
        provider: "billplz",
        provider_bill_id: bill.id,
        checkout_url: bill.url,
        amount: offer.amount,
        currency: "MYR",
        status: "pending",
        metadata: {
          mode,
          billing_interval: billingInterval,
          description: offer.description,
        },
      });
      if (insertError) throw insertError;
      return json({ mode, url: bill.url });
    }

    if (action === "complete-demo-payment") {
      if (mode !== "demo") return json({ error: "Demo payment completion is disabled." }, 403);
      const { data: payment, error: paymentError } = await admin
        .from("analytics_payment_events")
        .select("id,status,provider,metadata")
        .eq("id", body.paymentId)
        .eq("user_id", user.id)
        .eq("provider", "billplz_demo")
        .maybeSingle();
      if (paymentError) throw paymentError;
      if (!payment) return json({ error: "Demo bill was not found." }, 404);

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
          provider_bill_id: String(body.paymentId),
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
      return json({ membership: membershipResponse(subscription) });
    }

    if (action === "reset-demo-membership") {
      const { data: current, error: currentError } = await admin.from("analytics_subscriptions")
        .select("provider").eq("user_id", user.id).maybeSingle();
      if (currentError) throw currentError;
      if (current?.provider === "billplz") {
        return json({ error: "A real membership cannot be reset from the demo." }, 403);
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
      return json({ membership: membershipResponse(subscription) });
    }

    return json({ error: "Unknown membership action." }, 400);
  } catch (error) {
    console.error(error);
    return json({ error: error instanceof Error ? error.message : "Unexpected membership error." }, 500);
  }
});

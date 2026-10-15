import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.0";

const textEncoder = new TextEncoder();

function serviceKey() {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) return JSON.parse(keys).default as string;
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

async function hmacSha256(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, textEncoder.encode(value)));
  return Array.from(signature).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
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
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const xSignatureKey = Deno.env.get("BILLPLZ_X_SIGNATURE_KEY");
  if (!xSignatureKey) return new Response("Webhook is not configured", { status: 503 });

  try {
    const form = await request.formData();
    const receivedSignature = String(form.get("x_signature") ?? "");
    const pairs = Array.from(form.entries())
      .filter(([key]) => key !== "x_signature")
      .map(([key, value]) => `${key}${String(value)}`)
      .sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase()));
    const expectedSignature = await hmacSha256(pairs.join("|"), xSignatureKey);
    if (!receivedSignature || !safeEqual(expectedSignature, receivedSignature)) {
      return new Response("Invalid signature", { status: 401 });
    }

    const billId = String(form.get("id") ?? "");
    const paid = String(form.get("paid") ?? "false") === "true";
    const state = String(form.get("state") ?? "due");
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: payment, error: paymentError } = await admin
      .from("analytics_payment_events")
      .select("id,user_id,status,amount,metadata")
      .eq("provider", "billplz")
      .eq("provider_bill_id", billId)
      .maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment) return new Response("Unknown bill", { status: 404 });

    if (paid && state === "paid") {
      if (payment.status === "paid") return new Response("OK", { status: 200 });
      const callbackAmount = Number(form.get("amount"));
      const paidAmount = Number(form.get("paid_amount"));
      if (callbackAmount !== payment.amount || paidAmount !== payment.amount) {
        return new Response("Payment amount mismatch", { status: 400 });
      }
      const billingInterval = payment.metadata?.billing_interval === "year" ? "year" : "month";
      const now = new Date();
      const periodEnd = addMembershipPeriod(now, billingInterval);
      const { error: subscriptionError } = await admin.from("analytics_subscriptions").upsert({
        user_id: payment.user_id,
        plan: "member",
        status: "active",
        provider: "billplz",
        provider_bill_id: billId,
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
        updated_at: now.toISOString(),
      }, { onConflict: "user_id" });
      if (subscriptionError) throw subscriptionError;
      const { error: eventError } = await admin.from("analytics_payment_events").update({
        status: "paid",
        paid_at: String(form.get("paid_at") ?? now.toISOString()),
        updated_at: now.toISOString(),
        metadata: Object.fromEntries(form.entries()),
      }).eq("id", payment.id);
      if (eventError) throw eventError;
    }

    return new Response("OK", { status: 200 });
  } catch (error) {
    console.error(error);
    return new Response("Webhook processing failed", { status: 500 });
  }
});

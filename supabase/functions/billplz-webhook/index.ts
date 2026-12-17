import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.0";
import { enforceRateLimit, PublicRequestError, serviceKey, writeAudit } from "../_shared/security.ts";

const textEncoder = new TextEncoder();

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
  const requestId = crypto.randomUUID();
  const respond = (body: string, status = 200) => new Response(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "X-Request-ID": requestId,
    },
  });
  if (request.method !== "POST") return respond("Method not allowed", 405);
  const xSignatureKey = Deno.env.get("BILLPLZ_X_SIGNATURE_KEY");
  if (!xSignatureKey) return respond("Webhook is not configured", 503);

  try {
    const declaredLength = Number(request.headers.get("Content-Length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > 65536) return respond("Request too large", 413);
    const rawBody = await request.text();
    if (textEncoder.encode(rawBody).length > 65536) return respond("Request too large", 413);
    const form = new URLSearchParams(rawBody);
    const receivedSignature = String(form.get("x_signature") ?? "");
    const pairs = Array.from(form.entries())
      .filter(([key]) => key !== "x_signature")
      .map(([key, value]) => `${key}${String(value)}`)
      .sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase()));
    const expectedSignature = await hmacSha256(pairs.join("|"), xSignatureKey);
    if (!receivedSignature || !safeEqual(expectedSignature, receivedSignature)) {
      return respond("Invalid signature", 401);
    }

    const billId = String(form.get("id") ?? "");
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(billId)) return respond("Invalid bill", 400);
    const paid = String(form.get("paid") ?? "false") === "true";
    const state = String(form.get("state") ?? "due");
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await enforceRateLimit(admin, `billplz-webhook:${billId}`, "webhook.billplz", 30, 5 * 60);
    const { data: payment, error: paymentError } = await admin
      .from("analytics_payment_events")
      .select("id,user_id,status,amount,metadata")
      .eq("provider", "billplz")
      .eq("provider_bill_id", billId)
      .maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment) return respond("Unknown bill", 404);

    if (paid && state === "paid") {
      if (payment.status === "paid") return respond("OK");
      const callbackAmount = Number(form.get("amount"));
      const paidAmount = Number(form.get("paid_amount"));
      if (callbackAmount !== payment.amount || paidAmount !== payment.amount) {
        return respond("Payment amount mismatch", 400);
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
      const suppliedPaidAt = String(form.get("paid_at") ?? "");
      const parsedPaidAt = new Date(suppliedPaidAt);
      const paidAt = suppliedPaidAt && !Number.isNaN(parsedPaidAt.getTime())
        ? parsedPaidAt.toISOString()
        : now.toISOString();
      const safeMetadata = Object.fromEntries(
        Array.from(form.entries())
          .filter(([key]) => key !== "x_signature")
          .slice(0, 50)
          .map(([key, value]) => [key.slice(0, 100), String(value).slice(0, 1000)]),
      );
      const { error: eventError } = await admin.from("analytics_payment_events").update({
        status: "paid",
        paid_at: paidAt,
        updated_at: now.toISOString(),
        metadata: safeMetadata,
      }).eq("id", payment.id);
      if (eventError) throw eventError;
      await writeAudit(admin, {
        actorUserId: payment.user_id,
        action: "payment.confirmed",
        targetType: "payment",
        targetId: payment.id,
        requestId,
        metadata: { provider: "billplz", amount: payment.amount },
      });
    }

    return respond("OK");
  } catch (error) {
    if (error instanceof PublicRequestError) return respond(error.message, error.status);
    console.error("Billplz webhook failed", {
      requestId,
      message: error instanceof Error ? error.message : String(error),
    });
    return respond("Webhook processing failed", 500);
  }
});

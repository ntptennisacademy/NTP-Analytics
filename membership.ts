import { supabase } from './supabaseClient';
import type { Membership } from './types';

export type BillingInterval = 'month' | 'year';

export interface MembershipSettings {
  monthlyPriceSen: number;
  yearlyPriceSen: number;
  currency: 'MYR';
  updatedAt: string;
}

export interface PromotionSummary {
  id: string;
  codeHint: string;
  label: string;
  durationDays: number;
  maxRedemptions: number | null;
  redemptionCount: number;
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
}

export interface AccessOverview {
  isAdmin: boolean;
  role?: 'owner' | 'admin';
  settings: MembershipSettings;
  referral: {
    code: string;
    successfulReferrals: number;
    rewardDays: number;
    hasRedeemed: boolean;
  };
  promos?: PromotionSummary[];
}

export const FREE_MEMBERSHIP: Membership = {
  plan: 'free',
  status: 'inactive',
  provider: null,
  currentPeriodEnd: null,
};

export function hasMemberAccess(membership: Membership): boolean {
  if (membership.plan !== 'member' || membership.status !== 'active') return false;
  return !membership.currentPeriodEnd || new Date(membership.currentPeriodEnd).getTime() > Date.now();
}

export async function loadMembership(userId: string): Promise<Membership> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('analytics_subscriptions')
    .select('plan,status,provider,current_period_end')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const { data: created, error: createError } = await supabase
      .from('analytics_subscriptions')
      .insert({ user_id: userId })
      .select('plan,status,provider,current_period_end')
      .single();
    if (createError) throw createError;
    return {
      plan: created.plan,
      status: created.status,
      provider: created.provider,
      currentPeriodEnd: created.current_period_end,
    } as Membership;
  }
  return {
    plan: data.plan,
    status: data.status,
    provider: data.provider,
    currentPeriodEnd: data.current_period_end,
  } as Membership;
}

interface DemoCheckout {
  id: string;
  amount: number;
  currency: 'MYR';
  description: string;
  billingInterval: BillingInterval;
}

interface CheckoutResponse {
  mode: 'demo' | 'sandbox' | 'production';
  checkout?: DemoCheckout;
  url?: string;
}

async function invokeMembership<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.functions.invoke('billplz-membership', { body });
  if (error) {
    let message = error.message || 'The membership service could not be reached.';
    const response = (error as { context?: Response }).context;
    if (response) {
      try {
        const payload = await response.clone().json() as { error?: string };
        if (payload.error) message = payload.error;
      } catch {
        // Keep the SDK message when the response is not JSON.
      }
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

async function invokeAccess<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.functions.invoke('analytics-access', { body });
  if (error) {
    let message = error.message || 'The membership access service could not be reached.';
    const response = (error as { context?: Response }).context;
    if (response) {
      try {
        const payload = await response.clone().json() as { error?: string };
        if (payload.error) message = payload.error;
      } catch {
        // Keep the SDK message when the response is not JSON.
      }
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export function createMembershipCheckout(billingInterval: BillingInterval) {
  return invokeMembership<CheckoutResponse>({ action: 'create-checkout', billingInterval });
}

export async function completeDemoCheckout(paymentId: string): Promise<Membership> {
  const data = await invokeMembership<{ membership: Membership }>({
    action: 'complete-demo-payment',
    paymentId,
  });
  return data.membership;
}

export async function resetDemoMembership(): Promise<Membership> {
  const data = await invokeMembership<{ membership: Membership }>({ action: 'reset-demo-membership' });
  return data.membership;
}

export function loadAccessOverview() {
  return invokeAccess<AccessOverview>({ action: 'overview' });
}

export async function redeemPromotion(code: string): Promise<Membership> {
  const data = await invokeAccess<{ membership: Membership }>({ action: 'redeem', code });
  return data.membership;
}

export async function redeemReferral(code: string): Promise<Membership> {
  const data = await invokeAccess<{ membership: Membership }>({ action: 'redeem-referral', code });
  return data.membership;
}

export async function saveMembershipSettings(
  monthlyPriceSen: number,
  yearlyPriceSen: number,
): Promise<MembershipSettings> {
  const data = await invokeAccess<{ settings: MembershipSettings }>({
    action: 'save-settings',
    monthlyPriceSen,
    yearlyPriceSen,
  });
  return data.settings;
}

export async function createPromotion(input: {
  code?: string;
  label: string;
  durationDays: number;
  maxRedemptions: number | null;
  expiresAt: string | null;
}) {
  return invokeAccess<{ code: string; promo: PromotionSummary }>({
    action: 'create-promo',
    ...input,
  });
}

export function disablePromotion(id: string) {
  return invokeAccess<{ success: true }>({ action: 'disable-promo', id });
}

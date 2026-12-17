import { supabase } from './supabaseClient';
import type { Membership } from './types';
import { PublicAppError, safeUserError } from './errorMessages';

export type BillingInterval = 'month' | 'year';

export const CURRENT_TERMS_VERSION = '2026-10-15';
export const CURRENT_PRIVACY_VERSION = '2026-10-15';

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

export interface CampaignSummary {
  id: string;
  title: string;
  message: string;
  imagePath: string | null;
  imageAlt: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  startsAt: string;
  endsAt: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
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
  campaigns?: CampaignSummary[];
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
  if (!supabase) throw new PublicAppError('Supabase is not configured.');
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
  if (!supabase) throw new PublicAppError('Supabase is not configured.');
  const { data, error } = await supabase.functions.invoke('billplz-membership', { body });
  if (error) {
    let message = safeUserError(error, 'The membership service could not be reached. Please try again.');
    const response = (error as { context?: Response }).context;
    if (response) {
      try {
        const payload = await response.clone().json() as { error?: string };
        if (payload.error && payload.error.length <= 300) message = payload.error;
      } catch {
        // Keep the generic or allowlisted SDK message when the response is not JSON.
      }
    }
    throw new PublicAppError(message);
  }
  if (data?.error) throw new PublicAppError(data.error);
  return data as T;
}

async function invokeAccess<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new PublicAppError('Supabase is not configured.');
  const { data, error } = await supabase.functions.invoke('analytics-access', { body });
  if (error) {
    let message = safeUserError(error, 'The membership access service could not be reached. Please try again.');
    const response = (error as { context?: Response }).context;
    if (response) {
      try {
        const payload = await response.clone().json() as { error?: string };
        if (payload.error && payload.error.length <= 300) message = payload.error;
      } catch {
        // Keep the generic or allowlisted SDK message when the response is not JSON.
      }
    }
    throw new PublicAppError(message);
  }
  if (data?.error) throw new PublicAppError(data.error);
  return data as T;
}

export function createMembershipCheckout(billingInterval: BillingInterval) {
  return invokeMembership<CheckoutResponse>({
    action: 'create-checkout',
    billingInterval,
    legalAcceptance: {
      accepted: true,
      termsVersion: CURRENT_TERMS_VERSION,
      privacyVersion: CURRENT_PRIVACY_VERSION,
    },
  });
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

export async function loadActiveCampaign(): Promise<CampaignSummary | null> {
  const data = await invokeAccess<{ campaign: CampaignSummary | null }>({ action: 'active-campaign' });
  return data.campaign;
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

export async function saveCampaign(input: {
  id?: string;
  title: string;
  message: string;
  imagePath: string | null;
  imageAlt: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
}): Promise<CampaignSummary> {
  const data = await invokeAccess<{ campaign: CampaignSummary }>({ action: 'save-campaign', ...input });
  return data.campaign;
}

export function setCampaignActive(id: string, active: boolean) {
  return invokeAccess<{ campaign: CampaignSummary }>({ action: 'set-campaign-active', id, active });
}

const CAMPAIGN_IMAGE_BUCKET = 'analytics-campaigns';
const CAMPAIGN_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function campaignImageUrl(path: string | null): string | null {
  if (!supabase || !path) return null;
  return supabase.storage.from(CAMPAIGN_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function uploadCampaignImage(file: File): Promise<string> {
  if (!supabase) throw new PublicAppError('Supabase is not configured.');
  const extension = CAMPAIGN_IMAGE_TYPES[file.type];
  if (!extension) throw new PublicAppError('Use a JPG, PNG or WebP image.');
  if (file.size > 5 * 1024 * 1024) throw new PublicAppError('Campaign images must be 5 MB or smaller.');

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new PublicAppError('Your account could not be verified for this upload.');
  const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(CAMPAIGN_IMAGE_BUCKET).upload(path, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function removeCampaignImage(path: string): Promise<void> {
  if (!supabase) throw new PublicAppError('Supabase is not configured.');
  const { error } = await supabase.storage.from(CAMPAIGN_IMAGE_BUCKET).remove([path]);
  if (error) throw error;
}

import React from 'react';
import type { Membership } from '../types';
import { Card, Header, SegmentedControl } from '../components/UI';
import LegalLinks from '../components/LegalLinks';
import { PublicAppError, safeUserError } from '../errorMessages';
import {
  completeDemoCheckout,
  campaignImageUrl,
  createPromotion,
  createMembershipCheckout,
  disablePromotion,
  hasMemberAccess,
  loadAccessOverview,
  redeemPromotion,
  removeCampaignImage,
  resetDemoMembership,
  saveCampaign,
  saveMembershipSettings,
  setCampaignActive,
  type AccessOverview,
  type BillingInterval,
  type CampaignSummary,
  uploadCampaignImage,
} from '../membership';

interface MembershipViewProps {
  accountId: string;
  membership: Membership;
  email: string;
  onMembershipChange: (membership: Membership) => void;
  onSignOut: () => void;
  isAppInstalled: boolean;
  onInstallApp: () => void;
  onBack?: () => void;
}

interface DemoCheckout {
  id: string;
  amount: number;
  currency: 'MYR';
  description: string;
  billingInterval: BillingInterval;
}

// Account is mounted and unmounted as users change bottom tabs. Keep the last
// verified overview in memory so returning to Account does not briefly remove
// the referral card while the fresh server response is loading.
const accessOverviewCache = new Map<string, AccessOverview>();

interface CampaignDraft {
  id: string;
  title: string;
  message: string;
  imagePath: string;
  originalImagePath: string;
  imageAlt: string;
  ctaLabel: string;
  ctaUrl: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
}

const emptyCampaign: CampaignDraft = {
  id: '', title: '', message: '', imagePath: '', originalImagePath: '', imageAlt: '',
  ctaLabel: '', ctaUrl: '', startsAt: '', endsAt: '', active: true,
};

const toLocalDateTime = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

const FeatureRow: React.FC<{ label: string; free: string; member: string }> = ({ label, free, member }) => (
  <div className="grid grid-cols-[1.35fr_.75fr_.75fr] items-center gap-2 border-t border-iosDivider/20 px-4 py-3 text-xs">
    <span className="font-semibold text-black">{label}</span>
    <span className="text-center font-medium text-iosGray">{free}</span>
    <span className="text-center font-bold text-primary">{member}</span>
  </div>
);

const MembershipView: React.FC<MembershipViewProps> = ({
  accountId,
  membership,
  email,
  onMembershipChange,
  onSignOut,
  isAppInstalled,
  onInstallApp,
  onBack,
}) => {
  const cachedOverview = accessOverviewCache.get(accountId);
  const [ownerPanel, setOwnerPanel] = React.useState('campaigns');
  const [copyStatus, setCopyStatus] = React.useState('');
  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Select the code to copy it manually');
    }
  };
  const [checkout, setCheckout] = React.useState<DemoCheckout | null>(null);
  const [billingInterval, setBillingInterval] = React.useState<BillingInterval>('year');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [overview, setOverview] = React.useState<AccessOverview | null>(() => cachedOverview ?? null);
  const [promoCode, setPromoCode] = React.useState('');
  const [monthlyPrice, setMonthlyPrice] = React.useState(() => ((cachedOverview?.settings.monthlyPriceSen ?? 1000) / 100).toFixed(2));
  const [yearlyPrice, setYearlyPrice] = React.useState(() => ((cachedOverview?.settings.yearlyPriceSen ?? 9900) / 100).toFixed(2));
  const [newPromo, setNewPromo] = React.useState({
    code: '', label: '', durationDays: '30', maxRedemptions: '', expiresAt: '',
  });
  const [createdCode, setCreatedCode] = React.useState('');
  const [campaignDraft, setCampaignDraft] = React.useState(emptyCampaign);
  const [campaignImageFile, setCampaignImageFile] = React.useState<File | null>(null);
  const [campaignImagePreview, setCampaignImagePreview] = React.useState('');
  const [acceptedPurchaseTerms, setAcceptedPurchaseTerms] = React.useState(false);
  const isMember = hasMemberAccess(membership);
  const settings = overview?.settings;
  const monthlyPriceSen = settings?.monthlyPriceSen ?? 1000;
  const yearlyPriceSen = settings?.yearlyPriceSen ?? 9900;
  const yearlySavingSen = Math.max(0, monthlyPriceSen * 12 - yearlyPriceSen);
  const expiryDate = membership.currentPeriodEnd ? new Date(membership.currentPeriodEnd) : null;
  const daysRemaining = expiryDate
    ? Math.max(0, Math.ceil((expiryDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : null;

  const formatPrice = (sen: number) => new Intl.NumberFormat('en-MY', {
    style: 'currency', currency: 'MYR', minimumFractionDigits: sen % 100 ? 2 : 0,
  }).format(sen / 100);

  const applyOverview = React.useCallback((next: AccessOverview) => {
    accessOverviewCache.set(accountId, next);
    setOverview(next);
    setMonthlyPrice((next.settings.monthlyPriceSen / 100).toFixed(2));
    setYearlyPrice((next.settings.yearlyPriceSen / 100).toFixed(2));
  }, [accountId]);

  React.useEffect(() => {
    let active = true;
    loadAccessOverview()
      .then(next => { if (active) applyOverview(next); })
      .catch(loadError => {
        if (active) setError(safeUserError(loadError, 'Could not load membership settings.'));
      });
    return () => { active = false; };
  }, [applyOverview]);

  const beginCheckout = async () => {
    if (!acceptedPurchaseTerms) {
      setError('Please agree to the Terms and acknowledge the Privacy Notice before continuing.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await createMembershipCheckout(billingInterval);
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      if (!result.checkout) throw new PublicAppError('No checkout was returned.');
      setCheckout(result.checkout);
    } catch (checkoutError) {
      setError(safeUserError(checkoutError, 'Could not start checkout.'));
    } finally {
      setBusy(false);
    }
  };

  const completeCheckout = async () => {
    if (!checkout) return;
    setBusy(true);
    setError('');
    try {
      const nextMembership = await completeDemoCheckout(checkout.id);
      onMembershipChange(nextMembership);
      setCheckout(null);
    } catch (checkoutError) {
      setError(safeUserError(checkoutError, 'Could not complete demo payment.'));
    } finally {
      setBusy(false);
    }
  };

  const resetDemo = async () => {
    if (!window.confirm('Reset this demo membership and return to the Free plan?')) return;
    setBusy(true);
    setError('');
    try {
      onMembershipChange(await resetDemoMembership());
    } catch (resetError) {
      setError(safeUserError(resetError, 'Could not reset demo membership.'));
    } finally {
      setBusy(false);
    }
  };

  const redeemCode = async () => {
    if (!promoCode.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const nextMembership = await redeemPromotion(promoCode);
      onMembershipChange(nextMembership);
      setPromoCode('');
      setNotice(`Promotion applied. Membership is active until ${new Date(nextMembership.currentPeriodEnd || '').toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' })}.`);
      applyOverview(await loadAccessOverview());
    } catch (redeemError) {
      setError(safeUserError(redeemError, 'Could not redeem this promotion code.'));
    } finally {
      setBusy(false);
    }
  };

  const savePrices = async () => {
    const monthlySen = Math.round(Number(monthlyPrice) * 100);
    const yearlySen = Math.round(Number(yearlyPrice) * 100);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const nextSettings = await saveMembershipSettings(monthlySen, yearlySen);
      setOverview(current => current ? { ...current, settings: nextSettings } : current);
      setMonthlyPrice((nextSettings.monthlyPriceSen / 100).toFixed(2));
      setYearlyPrice((nextSettings.yearlyPriceSen / 100).toFixed(2));
      setNotice('Membership prices updated. New Billplz bills will use these prices.');
    } catch (saveError) {
      setError(safeUserError(saveError, 'Could not save the prices.'));
    } finally {
      setBusy(false);
    }
  };

  const addPromotion = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    setCreatedCode('');
    try {
      const result = await createPromotion({
        code: newPromo.code.trim() || undefined,
        label: newPromo.label.trim(),
        durationDays: Number(newPromo.durationDays),
        maxRedemptions: newPromo.maxRedemptions ? Number(newPromo.maxRedemptions) : null,
        expiresAt: newPromo.expiresAt ? new Date(`${newPromo.expiresAt}T23:59:59`).toISOString() : null,
      });
      setCreatedCode(result.code);
      setNewPromo({ code: '', label: '', durationDays: '30', maxRedemptions: '', expiresAt: '' });
      applyOverview(await loadAccessOverview());
      setNotice('Promotion code created. Copy it now—the full code is not stored and cannot be shown again.');
    } catch (createError) {
      setError(safeUserError(createError, 'Could not create the promotion code.'));
    } finally {
      setBusy(false);
    }
  };

  const turnOffPromotion = async (id: string) => {
    if (!window.confirm('Disable this promotion code? Existing memberships will keep their granted time.')) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await disablePromotion(id);
      applyOverview(await loadAccessOverview());
      setNotice('Promotion code disabled.');
    } catch (disableError) {
      setError(safeUserError(disableError, 'Could not disable the promotion code.'));
    } finally {
      setBusy(false);
    }
  };

  const editCampaign = (campaign: CampaignSummary) => {
    if (campaignImagePreview.startsWith('blob:')) URL.revokeObjectURL(campaignImagePreview);
    setCampaignImageFile(null);
    setCampaignImagePreview(campaignImageUrl(campaign.imagePath) ?? '');
    setCampaignDraft({
      id: campaign.id,
      title: campaign.title,
      message: campaign.message,
      imagePath: campaign.imagePath ?? '',
      originalImagePath: campaign.imagePath ?? '',
      imageAlt: campaign.imageAlt ?? '',
      ctaLabel: campaign.ctaLabel ?? '',
      ctaUrl: campaign.ctaUrl ?? '',
      startsAt: toLocalDateTime(campaign.startsAt),
      endsAt: toLocalDateTime(campaign.endsAt),
      active: campaign.active,
    });
    window.setTimeout(() => document.getElementById('campaign-editor-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const resetCampaignEditor = () => {
    if (campaignImagePreview.startsWith('blob:')) URL.revokeObjectURL(campaignImagePreview);
    setCampaignImageFile(null);
    setCampaignImagePreview('');
    setCampaignDraft(emptyCampaign);
  };

  const chooseCampaignImage = (file: File | null) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Use a JPG, PNG or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Campaign images must be 5 MB or smaller.');
      return;
    }
    if (campaignImagePreview.startsWith('blob:')) URL.revokeObjectURL(campaignImagePreview);
    setError('');
    setCampaignImageFile(file);
    setCampaignImagePreview(URL.createObjectURL(file));
  };

  const clearCampaignImage = () => {
    if (campaignImagePreview.startsWith('blob:')) URL.revokeObjectURL(campaignImagePreview);
    setCampaignImageFile(null);
    setCampaignImagePreview('');
    setCampaignDraft(current => ({ ...current, imagePath: '', imageAlt: '' }));
  };

  const publishCampaign = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    let uploadedPath = '';
    let saved = false;
    try {
      const nextImagePath = campaignImageFile
        ? (uploadedPath = await uploadCampaignImage(campaignImageFile))
        : (campaignDraft.imagePath || null);
      if (nextImagePath && !campaignDraft.imageAlt.trim()) {
        throw new PublicAppError('Describe the campaign image for screen-reader users.');
      }
      await saveCampaign({
        id: campaignDraft.id || undefined,
        title: campaignDraft.title.trim(),
        message: campaignDraft.message.trim(),
        imagePath: nextImagePath,
        imageAlt: nextImagePath ? campaignDraft.imageAlt.trim() : null,
        ctaLabel: campaignDraft.ctaLabel.trim() || null,
        ctaUrl: campaignDraft.ctaUrl.trim() || null,
        startsAt: campaignDraft.startsAt ? new Date(campaignDraft.startsAt).toISOString() : null,
        endsAt: campaignDraft.endsAt ? new Date(campaignDraft.endsAt).toISOString() : null,
        active: campaignDraft.active,
      });
      saved = true;
      const oldImagePath = campaignDraft.originalImagePath;
      resetCampaignEditor();
      applyOverview(await loadAccessOverview());
      setNotice(campaignDraft.active
        ? 'Campaign published. It will appear on each app launch during its schedule.'
        : 'Campaign saved as inactive.');
      if (oldImagePath && oldImagePath !== nextImagePath) {
        removeCampaignImage(oldImagePath).catch(cleanupError => console.warn('Old campaign image cleanup failed.', cleanupError));
      }
    } catch (saveError) {
      if (uploadedPath && !saved) {
        removeCampaignImage(uploadedPath).catch(cleanupError => console.warn('Unused campaign image cleanup failed.', cleanupError));
      }
      setError(safeUserError(saveError, 'Could not save the campaign.'));
    } finally {
      setBusy(false);
    }
  };

  const changeCampaignStatus = async (campaign: CampaignSummary, active: boolean) => {
    const action = active ? 'activate' : 'pause';
    if (!window.confirm(`${action === 'activate' ? 'Activate' : 'Pause'} “${campaign.title}”?`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await setCampaignActive(campaign.id, active);
      applyOverview(await loadAccessOverview());
      setNotice(active
        ? 'Campaign activated. Any previously active campaign was paused.'
        : 'Campaign paused. It will no longer appear when users open the app.');
    } catch (statusError) {
      setError(safeUserError(statusError, 'Could not update the campaign.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="account-screen min-h-[100dvh] bg-iosBg pb-8">
      <Header
        title="Account"
        leftAction={onBack ? (
          <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm font-bold">
            <i className="fa-solid fa-chevron-left text-xs" />Back
          </button>
        ) : undefined}
      />
      <div className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
        <div className="plan-summary surface rounded-3xl bg-white p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-iosGray">Current plan</p>
              <h2 className="mt-1 text-3xl font-bold tracking-tight">{isMember ? 'Member' : 'Free'}</h2>
              <p className="mt-1 break-all text-sm font-medium text-iosGray">{email}</p>
              {overview?.isAdmin && (
                <p className="mt-2 text-xs font-semibold tracking-normal text-primary">
                  <i className="fa-solid fa-shield-halved mr-1.5" />{overview.role === 'owner' ? 'App owner' : 'App admin'}
                </p>
              )}
            </div>
            <span className="rounded-full bg-blue-50 text-primary shrink-0 px-3 py-1.5 text-xs font-semibold tracking-normal">
              {isMember ? 'Active' : 'Limited'}
            </span>
          </div>
          {isMember && membership.currentPeriodEnd && (
            <div className="border-t border-iosDivider/40 mt-4 pt-3">
              <p className="text-sm font-medium text-iosGray">Membership expires</p>
              <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
                <p className="text-base font-semibold">
                  {expiryDate?.toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
                {daysRemaining !== null && (
                  <p className="shrink-0 text-xs font-bold text-iosGray">
                    {daysRemaining} day{daysRemaining === 1 ? '' : 's'} left
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <Card className="overflow-hidden bg-white p-0">
          <div className="grid grid-cols-[1.35fr_.75fr_.75fr] gap-2 px-4 py-3 text-xs font-semibold tracking-normal text-iosGray">
            <span>Feature</span><span className="text-center">Free</span><span className="text-center text-primary">Member</span>
          </div>
          <FeatureRow label="Saved players" free="1" member="Unlimited" />
          <FeatureRow label="Match format" free="1 set" member="All" />
          <FeatureRow label="Match recording" free="Yes" member="Yes" />
          <FeatureRow label="Match statistics" free="Yes" member="Yes" />
          <FeatureRow label="PDF / DOC export" free="Locked" member="Included" />
        </Card>

        {overview?.referral ? (
          <Card className="overflow-hidden border-none bg-white p-0">
            <div className="bg-white p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-primary text-lg">
                  <i className="fa-solid fa-gift" />
                </div>
                <div>
                  <p className="text-xs font-semibold tracking-normal text-iosGray">Refer & earn</p>
                  <h3 className="mt-1 text-xl font-bold">7 days for both of you</h3>
                  <p className="mt-1 text-xs leading-5 text-iosGray">Every friend who enters your code while signing up gives each of you 7 membership days. Your rewards stack with no referral limit.</p>
                </div>
              </div>
              <div className="mt-5 flex flex-col gap-2 rounded-2xl bg-iosBg p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold tracking-normal text-iosGray">Your referral code</p>
                  <code className="mt-1 block select-all break-all text-xl font-semibold tracking-[0.12em]">{overview.referral.code}</code>
                </div>
                <button type="button" onClick={() => void copyCode(overview.referral.code)}
                  className="rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white">
                  <i className="fa-solid fa-copy mr-1.5" />{copyStatus === 'Copied' ? 'Copied' : 'Copy code'}
                </button>
              </div>
              <span role="status" className={copyStatus === 'Copied' ? 'sr-only' : 'text-sm'}>{copyStatus}</span>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-iosBg px-3 py-2.5">
                  <p className="text-2xl font-semibold">{overview.referral.successfulReferrals}</p>
                  <p className="text-xs font-bold tracking-normal text-iosGray">Friends joined</p>
                </div>
                <div className="rounded-xl bg-iosBg px-3 py-2.5">
                  <p className="text-2xl font-semibold">{overview.referral.rewardDays}</p>
                  <p className="text-xs font-bold tracking-normal text-iosGray">Days earned</p>
                </div>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="overflow-hidden border-none bg-white p-0" aria-busy="true" aria-label="Loading referral details">
            <div className="bg-white p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-primary text-lg">
                  <i className="fa-solid fa-gift" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-semibold tracking-normal text-iosGray">Refer &amp; earn</p>
                  <h3 className="mt-1 text-xl font-bold">7 days for both of you</h3>
                  <p className="mt-1 text-xs leading-5 text-iosGray">Loading your referral details…</p>
                </div>
              </div>
              <div className="mt-5 h-[70px] animate-pulse rounded-2xl bg-iosBg" />
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="h-[66px] animate-pulse rounded-xl bg-iosBg" />
                <div className="h-[66px] animate-pulse rounded-xl bg-iosBg" />
              </div>
            </div>
          </Card>
        )}

        <Card className="bg-white p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <i className="fa-solid fa-ticket" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-bold text-black">Have a promotion code?</h3>
              <p className="mt-1 text-xs leading-4 text-iosGray">Redeem it once on this account. Any free period is added after your current membership ends.</p>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input value={promoCode} onChange={event => setPromoCode(event.target.value.toUpperCase())}
              onKeyDown={event => { if (event.key === 'Enter') void redeemCode(); }}
              autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              placeholder="Enter promotion code" aria-label="Promotion code"
              className="min-w-0 flex-1 rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 font-mono text-sm font-bold outline-none focus:border-primary" />
            <button type="button" onClick={() => void redeemCode()} disabled={busy || !promoCode.trim()}
              className="rounded-xl bg-[#17395C] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
              Redeem
            </button>
          </div>
        </Card>

        {!isMember ? (
          <Card className="border-2 border-primary/15 bg-white p-5">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <i className="fa-solid fa-crown text-xl" />
            </div>
            <h3 className="text-center text-xl font-bold">Choose your membership</h3>
            <p className="mx-auto mt-2 max-w-xs text-center text-sm leading-5 text-iosGray">
              Unlock unlimited players, every match format, and match exports.
            </p>

            <div className="price-options my-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setBillingInterval('month')}
                aria-pressed={billingInterval === 'month'}
                className={`relative rounded-2xl border-2 p-4 text-left transition-colors ${billingInterval === 'month' ? 'border-primary bg-primary/5' : 'border-iosDivider/30 bg-iosBg'}`}>
                <span className="block text-xs font-semibold tracking-normal text-iosGray">Monthly</span>
                <span className="mt-2 block text-2xl font-semibold">{formatPrice(monthlyPriceSen)}</span>
                <span className="text-xs font-semibold text-iosGray">per month</span>
              </button>
              <button type="button" onClick={() => setBillingInterval('year')}
                aria-pressed={billingInterval === 'year'}
                className={`relative rounded-2xl border-2 p-4 text-left transition-colors ${billingInterval === 'year' ? 'border-primary bg-primary/5' : 'border-iosDivider/30 bg-iosBg'}`}>
                {yearlySavingSen > 0 && <span className="absolute -top-3 right-3 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white">Best value</span>}
                <span className="block text-xs font-semibold tracking-normal text-iosGray">Yearly</span>
                <span className="mt-2 block text-2xl font-semibold">{formatPrice(yearlyPriceSen)}</span>
                <span className="text-xs font-semibold text-iosGray">per year{yearlySavingSen > 0 ? ` · save ${formatPrice(yearlySavingSen)}` : ''}</span>
              </button>
            </div>

            <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-xl border border-iosDivider/30 bg-iosBg px-3 py-3 text-xs leading-5 text-iosGray">
              <input
                type="checkbox"
                checked={acceptedPurchaseTerms}
                onChange={event => setAcceptedPurchaseTerms(event.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
              />
              <span>
                I agree to the <a className="font-bold text-primary underline" href="/terms.html" target="_blank" rel="noreferrer">Terms</a>, including the payment and cancellation information, and acknowledge the <a className="font-bold text-primary underline" href="/privacy.html" target="_blank" rel="noreferrer">Privacy Notice</a>.
              </span>
            </label>
            <p className="mb-4 text-center text-[11px] leading-5 text-iosGray">
              Prepaid · No automatic renewal · Access starts after confirmed payment. Change-of-mind refunds are generally unavailable after activation; duplicate, incorrect or non-activated payments and statutory remedies remain covered.
            </p>

            <button type="button" onClick={() => void beginCheckout()} disabled={busy || !acceptedPurchaseTerms}
              className="w-full rounded-2xl bg-primary py-4 font-semibold text-white shadow-sm active:scale-[.98] disabled:opacity-50">
              {busy ? 'Preparing Billplz checkout…' : `Continue with ${billingInterval === 'year' ? `${formatPrice(yearlyPriceSen)} yearly` : `${formatPrice(monthlyPriceSen)} monthly`}`}
            </button>
          </Card>
        ) : membership.provider === 'billplz_demo' ? (
          <button type="button" onClick={() => void resetDemo()} disabled={busy}
            className="w-full py-3 text-xs font-semibold tracking-normal text-iosGray disabled:opacity-50">
            Reset demo membership
          </button>
        ) : null}

        {overview?.isAdmin && (
          <section className="space-y-4 pt-4" aria-labelledby="owner-controls-title">
            <div className="flex items-center gap-3 px-1">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#17395C] text-white">
                <i className="fa-solid fa-shield-halved" />
              </div>
              <div>
                <p className="text-xs font-semibold tracking-normal text-primary">Private</p>
                <h2 id="owner-controls-title" className="text-xl font-bold text-[#17395C]">Owner controls</h2>
              </div>
            </div>

            <SegmentedControl ariaLabel="Owner controls" value={ownerPanel} onChange={setOwnerPanel}
              options={[{label: 'Campaigns', value: 'campaigns'}, {label: 'Prices', value: 'prices'}, {label: 'Promotions', value: 'promos'}]}/>
            <div className="space-y-4" hidden={ownerPanel !== 'campaigns'}>
              <Card className="bg-white p-5">
                <div>
                  <p className="text-xs font-semibold tracking-normal text-primary">In-app campaign</p>
                  <h3 id="campaign-editor-title" className="mt-1 font-bold">{campaignDraft.id ? 'Edit campaign popup' : 'Create campaign popup'}</h3>
                  <p className="mt-1 text-xs leading-5 text-iosGray">The active campaign appears once whenever a signed-in user freshly opens the app. Users can always dismiss it.</p>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold text-iosGray sm:col-span-2">
                    Headline
                    <input value={campaignDraft.title} maxLength={80} placeholder="e.g. Get 1 month of membership free"
                      onChange={event => setCampaignDraft(current => ({ ...current, title: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray sm:col-span-2">
                    Message
                    <textarea value={campaignDraft.message} maxLength={500} rows={4} placeholder="Explain the offer and what the user should do."
                      onChange={event => setCampaignDraft(current => ({ ...current, message: event.target.value }))}
                      className="mt-1.5 w-full resize-y rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold leading-5 text-black outline-none focus:border-primary" />
                    <span className="mt-1 block text-right text-xs font-medium">{campaignDraft.message.length}/500</span>
                  </label>
                  <div className="sm:col-span-2">
                    <p className="text-xs font-bold text-iosGray">Campaign image (optional)</p>
                    {campaignImagePreview ? (
                      <div className="mt-1.5 overflow-hidden rounded-2xl border border-iosDivider/30 bg-iosBg">
                        <img src={campaignImagePreview} alt="Campaign artwork preview" className="max-h-72 w-full object-cover" />
                        <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                          <p className="text-xs font-semibold text-iosGray">Preview · JPG, PNG or WebP · maximum 5 MB</p>
                          <button type="button" onClick={clearCampaignImage} className="rounded-xl border border-red-200 px-4 py-2 text-xs font-semibold text-red-600">Remove image</button>
                        </div>
                      </div>
                    ) : (
                      <label className="mt-1.5 flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-primary/25 bg-primary/5 px-4 py-5 text-center outline-none focus-within:ring-2 focus-within:ring-primary">
                        <i className="fa-solid fa-image text-2xl text-primary" aria-hidden="true" />
                        <span className="mt-2 text-sm font-semibold text-[#17395C]">Choose an image</span>
                        <span className="mt-1 text-xs text-iosGray">Landscape images work best · maximum 5 MB</span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
                          onChange={event => chooseCampaignImage(event.target.files?.[0] ?? null)} />
                      </label>
                    )}
                  </div>
                  {campaignImagePreview && (
                    <label className="text-xs font-bold text-iosGray sm:col-span-2">
                      Image description for accessibility
                      <input value={campaignDraft.imageAlt} maxLength={150} placeholder="Describe what is shown in the image"
                        onChange={event => setCampaignDraft(current => ({ ...current, imageAlt: event.target.value }))}
                        className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                      <span className="mt-1 block text-xs font-medium">Required when an image is used. This is read aloud by screen readers.</span>
                    </label>
                  )}
                  <label className="text-xs font-bold text-iosGray">
                    Button text (optional)
                    <input value={campaignDraft.ctaLabel} maxLength={40} placeholder="e.g. View Instagram"
                      onChange={event => setCampaignDraft(current => ({ ...current, ctaLabel: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray">
                    Button link (optional)
                    <input type="url" inputMode="url" value={campaignDraft.ctaUrl} placeholder="https://instagram.com/..."
                      onChange={event => setCampaignDraft(current => ({ ...current, ctaUrl: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray">
                    Starts (blank = now)
                    <input type="datetime-local" value={campaignDraft.startsAt}
                      onChange={event => setCampaignDraft(current => ({ ...current, startsAt: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray">
                    Ends (optional)
                    <input type="datetime-local" value={campaignDraft.endsAt}
                      onChange={event => setCampaignDraft(current => ({ ...current, endsAt: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                  </label>
                </div>

                <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-iosBg px-3 py-3 text-sm font-bold text-black">
                  <input type="checkbox" checked={campaignDraft.active}
                    onChange={event => setCampaignDraft(current => ({ ...current, active: event.target.checked }))}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
                  <span><span className="block">Activate after saving</span><span className="mt-0.5 block text-xs font-medium leading-4 text-iosGray">Only one campaign is active at a time. Publishing this one pauses the previous campaign.</span></span>
                </label>

                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button type="button" onClick={() => void publishCampaign()}
                    disabled={busy || !campaignDraft.title.trim() || !campaignDraft.message.trim()}
                    className="rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-white disabled:opacity-50">
                    {campaignDraft.active ? 'Save & activate' : 'Save campaign'}
                  </button>
                  {campaignDraft.id && (
                    <button type="button" onClick={resetCampaignEditor} disabled={busy}
                      className="rounded-xl bg-iosBg px-6 py-3 text-sm font-semibold text-[#17395C] disabled:opacity-50">
                      Cancel editing
                    </button>
                  )}
                </div>
              </Card>

              <Card className="overflow-hidden bg-white p-0">
                <div className="border-b border-iosDivider/20 px-5 py-4">
                  <h3 className="font-bold">Campaign history</h3>
                  <p className="mt-1 text-xs text-iosGray">Edit, pause or reactivate an earlier popup.</p>
                </div>
                {overview.campaigns?.length ? overview.campaigns.map(item => {
                  const now = Date.now();
                  const isScheduled = new Date(item.startsAt).getTime() > now;
                  const isEnded = Boolean(item.endsAt && new Date(item.endsAt).getTime() <= now);
                  const status = item.active ? (isScheduled ? 'Scheduled' : isEnded ? 'Ended' : 'Active') : 'Paused';
                  return (
                    <div key={item.id} className="border-b border-iosDivider/20 px-5 py-4 last:border-0">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-[#17395C]">{item.title}</p>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tracking-normal ${item.active && !isEnded ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>{status}</span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs leading-5 text-iosGray">{item.message}</p>
                          <p className="mt-1 text-xs font-semibold text-iosGray">Starts {new Date(item.startsAt).toLocaleString('en-MY')}{item.endsAt ? ` · ends ${new Date(item.endsAt).toLocaleString('en-MY')}` : ' · no end date'}</p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button type="button" onClick={() => editCampaign(item)} disabled={busy}
                            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-[#17395C] disabled:opacity-50">Edit</button>
                          <button type="button" onClick={() => void changeCampaignStatus(item, !item.active)} disabled={busy}
                            className={`rounded-xl border px-4 py-2 text-xs font-semibold disabled:opacity-50 ${item.active ? 'border-red-200 text-red-600' : 'border-emerald-200 text-emerald-700'}`}>{item.active ? 'Pause' : 'Activate'}</button>
                        </div>
                      </div>
                    </div>
                  );
                }) : (
                  <p className="px-5 py-8 text-center text-sm text-iosGray">No campaigns created yet.</p>
                )}
              </Card>
            </div>
            <div className="space-y-4" hidden={ownerPanel !== 'prices'}>
              <Card className="bg-white p-5">
                <h3 className="font-bold">Membership prices</h3>
                <p className="mt-1 text-xs leading-4 text-iosGray">These prices control both this screen and all new Billplz bills.</p>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold text-iosGray">
                    Monthly price (RM)
                    <input type="number" inputMode="decimal" min="1" step="0.01" value={monthlyPrice}
                      onChange={event => setMonthlyPrice(event.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-base font-semibold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray">
                    Yearly price (RM)
                    <input type="number" inputMode="decimal" min="1" step="0.01" value={yearlyPrice}
                      onChange={event => setYearlyPrice(event.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-base font-semibold text-black outline-none focus:border-primary" />
                  </label>
                </div>
                <button type="button" onClick={() => void savePrices()} disabled={busy}
                  className="mt-4 w-full rounded-xl bg-primary py-3 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto sm:px-6">
                  Save prices
                </button>
              </Card>
            </div>
            <div className="space-y-4" hidden={ownerPanel !== 'promos'}>
              <Card className="bg-white p-5">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div>
                    <h3 className="font-bold">Create promotion code</h3>
                    <p className="mt-1 max-w-lg text-xs leading-4 text-iosGray">Leave the code blank to generate a strong one. The full code appears once after creation; only a secure hash is stored.</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold text-iosGray">
                    Promotion name
                    <input value={newPromo.label} maxLength={80} placeholder="e.g. School holiday trial"
                      onChange={event => setNewPromo(current => ({ ...current, label: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray">
                    Custom code (optional)
                    <input value={newPromo.code} maxLength={72} placeholder="Auto-generate"
                      onChange={event => setNewPromo(current => ({ ...current, code: event.target.value.toUpperCase() }))}
                      autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 font-mono text-sm font-bold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray">
                    Free membership (days)
                    <input type="number" inputMode="numeric" min="1" max="3650" value={newPromo.durationDays}
                      onChange={event => setNewPromo(current => ({ ...current, durationDays: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray">
                    Maximum uses (optional)
                    <input type="number" inputMode="numeric" min="1" max="100000" value={newPromo.maxRedemptions} placeholder="Unlimited"
                      onChange={event => setNewPromo(current => ({ ...current, maxRedemptions: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-semibold text-black outline-none focus:border-primary" />
                  </label>
                  <label className="text-xs font-bold text-iosGray sm:col-span-2">
                    Code expires (optional)
                    <input type="date" value={newPromo.expiresAt} min={new Date().toISOString().slice(0, 10)}
                      onChange={event => setNewPromo(current => ({ ...current, expiresAt: event.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-bold text-black outline-none focus:border-primary sm:max-w-xs" />
                  </label>
                </div>
                <button type="button" onClick={() => void addPromotion()} disabled={busy}
                  className="mt-4 w-full rounded-xl bg-[#17395C] py-3 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto sm:px-6">
                  Generate promotion
                </button>

                {createdCode && (
                  <div className="mt-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4">
                    <p className="text-xs font-semibold tracking-normal text-emerald-700">Copy this code now</p>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <code className="min-w-0 flex-1 break-all text-lg font-semibold text-emerald-950">{createdCode}</code>
                      <button type="button" onClick={() => void navigator.clipboard.writeText(createdCode)}
                        className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white">
                        <i className="fa-solid fa-copy mr-1.5" />Copy
                      </button>
                    </div>
                  </div>
                )}
              </Card>

              <Card className="overflow-hidden bg-white p-0">
                <div className="border-b border-iosDivider/20 px-5 py-4">
                  <h3 className="font-bold">Promotion history</h3>
                  <p className="mt-1 text-xs text-iosGray">Codes are shown as hints because the full values are not stored.</p>
                </div>
                {overview.promos?.length ? overview.promos.map(promo => (
                  <div key={promo.id} className="border-b border-iosDivider/20 px-5 py-4 last:border-0">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="font-semibold text-[#17395C]">{promo.codeHint}</code>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tracking-normal ${promo.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                            {promo.active ? 'Active' : 'Disabled'}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-black">{promo.label || 'Untitled promotion'} · {promo.durationDays} days</p>
                        <p className="mt-1 text-xs text-iosGray">
                          {promo.redemptionCount} / {promo.maxRedemptions ?? 'unlimited'} redeemed
                          {promo.expiresAt ? ` · expires ${new Date(promo.expiresAt).toLocaleDateString('en-MY')}` : ''}
                        </p>
                      </div>
                      {promo.active && (
                        <button type="button" onClick={() => void turnOffPromotion(promo.id)} disabled={busy}
                          className="shrink-0 rounded-xl border border-red-200 px-4 py-2 text-xs font-semibold text-red-600 disabled:opacity-50">
                          Disable
                        </button>
                      )}
                    </div>
                  </div>
                )) : (
                  <p className="px-5 py-8 text-center text-sm text-iosGray">No promotion codes created yet.</p>
                )}
              </Card>
            </div>
          </section>
        )}

        {notice && <p role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-center text-sm font-semibold text-emerald-700">{notice}</p>}
        {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-center text-sm font-semibold text-red-600">{error}</p>}

        <h2 className="text-xl font-bold tracking-tight pt-2">Settings</h2>
        <Card className="bg-white p-2">
          <button
            type="button"
            onClick={onInstallApp}
            disabled={isAppInstalled}
            className="flex min-h-16 w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-blue-50 disabled:cursor-default disabled:hover:bg-transparent"
          >
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${isAppInstalled ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-primary'}`}>
              <i className={`fa-solid ${isAppInstalled ? 'fa-check' : 'fa-mobile-screen-button'}`} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-black">Install app</span>
              <span className="mt-0.5 block text-xs leading-5 text-iosGray">
                {isAppInstalled ? 'NTP Analytics is installed on this device.' : 'Add NTP Analytics to this device for faster access.'}
              </span>
            </span>
            <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold tracking-normal ${isAppInstalled ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-primary'}`}>
              {isAppInstalled ? 'Installed' : 'Add'}
            </span>
          </button>
        </Card>

        <Card className="bg-white p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-primary">
              <i className="fa-solid fa-shield-halved" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-bold text-black">Privacy &amp; your data</h3>
              <p className="mt-1 text-xs leading-5 text-iosGray">
                Every user can request access to, correction or deletion of personal data held for NTP Analytics. This privacy process is available regardless of membership and is separate from the member-only PDF/DOC match-report export.
              </p>
            </div>
          </div>
          <a
            href={`mailto:ntptennisacademy@gmail.com?subject=${encodeURIComponent('NTP Analytics privacy request')}&body=${encodeURIComponent(`Account email: ${email}\n\nRequest type: Access copy / Correction / Delete Analytics data / Delete account\n\nDetails:`)}`}
            className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white"
          >
            <i className="fa-solid fa-envelope" aria-hidden="true" />Email a privacy request
          </a>
          <p className="mt-3 text-xs leading-5 text-iosGray">
            Send the request from your registered email and describe what you need. We verify identity before releasing, correcting or deleting personal data.
          </p>
        </Card>

        <Card className="bg-white p-2">
          <button type="button" onClick={onSignOut}
            className="flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-bold text-[#D92D20] transition-colors hover:bg-red-50">
            <span><i className="fa-solid fa-right-from-bracket mr-3 w-5 text-center" />Log out</span>
            <i className="fa-solid fa-chevron-right text-xs opacity-45" />
          </button>
        </Card>
        <p className="px-4 text-center text-[11px] leading-4 text-iosGray">
          Payments are processed by Billplz and membership activates only after its signed callback is verified. Plans renew manually for now.
        </p>
        <LegalLinks className="px-4 pt-1 text-iosGray" />
        <p className="px-4 text-center text-[11px] leading-4 text-iosGray">
          NTP TENNIS ACADEMY SDN. BHD. · Company No. 202401037181<br />
          <a className="underline" href="mailto:ntptennisacademy@gmail.com">ntptennisacademy@gmail.com</a> · <a className="underline" href="tel:+601123929564">+60 11-2392 9564</a>
        </p>
      </div>

      {checkout && (
        <div className="fixed inset-0 z-[130] flex items-end bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-6" onClick={() => !busy && setCheckout(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="demo-checkout-title" className="w-full rounded-t-[28px] bg-white p-6 shadow-xl sm:mx-auto sm:max-w-sm sm:rounded-[28px]" onClick={event => event.stopPropagation()}>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold tracking-[.2em] text-iosGray">Billplz sandbox demo</p>
                <h3 id="demo-checkout-title" className="mt-1 text-2xl font-bold text-[#17395C]">Payment details</h3>
              </div>
              <button type="button" onClick={() => setCheckout(null)} disabled={busy}
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-iosBg px-3 text-sm font-bold text-iosGray"><i className="fa-solid fa-xmark" aria-hidden="true" /><span>Close</span></button>
            </div>
            <div className="space-y-3 rounded-2xl bg-[#F4F8FB] p-4 text-sm">
              <div className="flex justify-between gap-4"><span className="text-iosGray">Bill</span><span className="text-right font-bold">{checkout.description}</span></div>
              <div className="flex justify-between gap-4"><span className="text-iosGray">Reference</span><span className="font-mono text-xs font-bold">{checkout.id.slice(0, 18)}</span></div>
              <div className="flex justify-between gap-4 border-t border-slate-200 pt-3"><span className="font-bold">Total</span><span className="text-xl font-semibold">RM {(checkout.amount / 100).toFixed(2)}</span></div>
            </div>
            <div className="my-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold leading-4 text-amber-800">
              DEMO: pressing Pay simulates Billplz’s signed server callback. No payment details are requested.
            </div>
            <button type="button" onClick={() => void completeCheckout()} disabled={busy}
              className="w-full rounded-2xl bg-[#17395C] py-4 font-semibold text-white shadow-sm active:scale-[.98] disabled:opacity-50">
              {busy ? 'Confirming demo payment…' : `Pay RM ${(checkout.amount / 100).toFixed(2)} (Demo)`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MembershipView;

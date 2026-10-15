import React from 'react';
import type { Membership } from '../types';
import { Card, Header } from '../components/UI';
import {
  completeDemoCheckout,
  createPromotion,
  createMembershipCheckout,
  disablePromotion,
  hasMemberAccess,
  loadAccessOverview,
  redeemReferral,
  redeemPromotion,
  resetDemoMembership,
  saveMembershipSettings,
  type AccessOverview,
  type BillingInterval,
} from '../membership';

interface MembershipViewProps {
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

const FeatureRow: React.FC<{ label: string; free: string; member: string }> = ({ label, free, member }) => (
  <div className="grid grid-cols-[1.35fr_.75fr_.75fr] items-center gap-2 border-t border-iosDivider/20 px-4 py-3 text-xs">
    <span className="font-semibold text-black">{label}</span>
    <span className="text-center font-medium text-iosGray">{free}</span>
    <span className="text-center font-bold text-primary">{member}</span>
  </div>
);

const MembershipView: React.FC<MembershipViewProps> = ({
  membership,
  email,
  onMembershipChange,
  onSignOut,
  isAppInstalled,
  onInstallApp,
  onBack,
}) => {
  const [checkout, setCheckout] = React.useState<DemoCheckout | null>(null);
  const [billingInterval, setBillingInterval] = React.useState<BillingInterval>('year');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [overview, setOverview] = React.useState<AccessOverview | null>(null);
  const [promoCode, setPromoCode] = React.useState('');
  const [referralCode, setReferralCode] = React.useState('');
  const [monthlyPrice, setMonthlyPrice] = React.useState('10.00');
  const [yearlyPrice, setYearlyPrice] = React.useState('99.00');
  const [newPromo, setNewPromo] = React.useState({
    code: '', label: '', durationDays: '30', maxRedemptions: '', expiresAt: '',
  });
  const [createdCode, setCreatedCode] = React.useState('');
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
    setOverview(next);
    setMonthlyPrice((next.settings.monthlyPriceSen / 100).toFixed(2));
    setYearlyPrice((next.settings.yearlyPriceSen / 100).toFixed(2));
  }, []);

  React.useEffect(() => {
    let active = true;
    loadAccessOverview()
      .then(next => { if (active) applyOverview(next); })
      .catch(loadError => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load membership settings.');
      });
    return () => { active = false; };
  }, [applyOverview]);

  const beginCheckout = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await createMembershipCheckout(billingInterval);
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      if (!result.checkout) throw new Error('No checkout was returned.');
      setCheckout(result.checkout);
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : 'Could not start checkout.');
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
      setError(checkoutError instanceof Error ? checkoutError.message : 'Could not complete demo payment.');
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
      setError(resetError instanceof Error ? resetError.message : 'Could not reset demo membership.');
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
      setError(redeemError instanceof Error ? redeemError.message : 'Could not redeem this promotion code.');
    } finally {
      setBusy(false);
    }
  };

  const redeemReferralCode = async () => {
    if (!referralCode.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const nextMembership = await redeemReferral(referralCode);
      onMembershipChange(nextMembership);
      setReferralCode('');
      applyOverview(await loadAccessOverview());
      setNotice('Referral accepted. You and your friend each received 7 membership days.');
    } catch (redeemError) {
      setError(redeemError instanceof Error ? redeemError.message : 'Could not redeem this referral code.');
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
      setError(saveError instanceof Error ? saveError.message : 'Could not save the prices.');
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
      setError(createError instanceof Error ? createError.message : 'Could not create the promotion code.');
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
      setError(disableError instanceof Error ? disableError.message : 'Could not disable the promotion code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-iosBg pb-28 lg:pb-8">
      <Header
        title="Account"
        leftAction={onBack ? (
          <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm font-bold">
            <i className="fa-solid fa-chevron-left text-xs" />Back
          </button>
        ) : undefined}
      />
      <div className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
        <div className="rounded-3xl bg-primary p-6 text-white shadow-xl shadow-blue-900/15">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-white/65">Current plan</p>
              <h2 className="mt-1 text-3xl font-black tracking-tight">{isMember ? 'Member' : 'Free'}</h2>
              <p className="mt-1 max-w-[240px] truncate text-xs font-medium text-white/75">{email}</p>
              {overview?.isAdmin && (
                <p className="mt-2 text-[10px] font-black uppercase tracking-[0.18em] text-white/70">
                  <i className="fa-solid fa-shield-halved mr-1.5" />{overview.role === 'owner' ? 'App owner' : 'App admin'}
                </p>
              )}
            </div>
            <span className="rounded-full bg-white/15 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider">
              {isMember ? 'Active' : 'Limited'}
            </span>
          </div>
          {isMember && membership.currentPeriodEnd && (
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white/65">Membership expires</p>
              <div className="mt-1 flex items-end justify-between gap-3">
                <p className="text-base font-black">
                  {expiryDate?.toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
                {daysRemaining !== null && (
                  <p className="shrink-0 text-xs font-bold text-white/75">
                    {daysRemaining} day{daysRemaining === 1 ? '' : 's'} left
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <Card className="overflow-hidden bg-white p-0">
          <div className="grid grid-cols-[1.35fr_.75fr_.75fr] gap-2 px-4 py-3 text-[10px] font-black uppercase tracking-wider text-iosGray">
            <span>Feature</span><span className="text-center">Free</span><span className="text-center text-primary">Member</span>
          </div>
          <FeatureRow label="Saved players" free="1" member="Unlimited" />
          <FeatureRow label="Match format" free="1 set" member="All" />
          <FeatureRow label="Match recording" free="Yes" member="Yes" />
          <FeatureRow label="Match statistics" free="Yes" member="Yes" />
          <FeatureRow label="PDF / DOC export" free="Locked" member="Included" />
        </Card>

        {overview?.referral && (
          <Card className="overflow-hidden border-2 border-primary/15 bg-white p-0">
            <div className="bg-[#17395C] p-5 text-white sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/12 text-lg">
                  <i className="fa-solid fa-gift" />
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/60">Refer & earn</p>
                  <h3 className="mt-1 text-xl font-black">7 days for both of you</h3>
                  <p className="mt-1 text-xs leading-5 text-white/70">Every friend who joins with your code gives each of you 7 membership days. Your rewards stack with no referral limit.</p>
                </div>
              </div>
              <div className="mt-5 flex flex-col gap-2 rounded-2xl bg-white/10 p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/55">Your referral code</p>
                  <code className="mt-1 block break-all text-xl font-black tracking-[0.12em]">{overview.referral.code}</code>
                </div>
                <button type="button" onClick={() => void navigator.clipboard.writeText(overview.referral.code)}
                  className="rounded-xl bg-white px-4 py-2.5 text-xs font-black text-[#17395C]">
                  <i className="fa-solid fa-copy mr-1.5" />Copy code
                </button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-white/8 px-3 py-2.5">
                  <p className="text-2xl font-black">{overview.referral.successfulReferrals}</p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Friends joined</p>
                </div>
                <div className="rounded-xl bg-white/8 px-3 py-2.5">
                  <p className="text-2xl font-black">{overview.referral.rewardDays}</p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Days earned</p>
                </div>
              </div>
            </div>
            <div className="p-5">
              {overview.referral.hasRedeemed ? (
                <div className="flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
                  <i className="fa-solid fa-circle-check" />You have already claimed your friend referral reward.
                </div>
              ) : (
                <>
                  <h4 className="font-black">Were you referred by a friend?</h4>
                  <p className="mt-1 text-xs text-iosGray">You can use one friend’s code on this account.</p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input value={referralCode} onChange={event => setReferralCode(event.target.value.toUpperCase())}
                      onKeyDown={event => { if (event.key === 'Enter') void redeemReferralCode(); }}
                      autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                      placeholder="Enter friend’s referral code" aria-label="Friend referral code"
                      className="min-w-0 flex-1 rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 font-mono text-sm font-bold uppercase outline-none focus:border-primary" />
                    <button type="button" onClick={() => void redeemReferralCode()} disabled={busy || !referralCode.trim()}
                      className="rounded-xl bg-primary px-5 py-3 text-sm font-black text-white disabled:opacity-50">
                      Claim 7 days
                    </button>
                  </div>
                </>
              )}
            </div>
          </Card>
        )}

        <Card className="bg-white p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <i className="fa-solid fa-ticket" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-black text-black">Have a promotion code?</h3>
              <p className="mt-1 text-xs leading-4 text-iosGray">Redeem it once on this account. Any free period is added after your current membership ends.</p>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input value={promoCode} onChange={event => setPromoCode(event.target.value.toUpperCase())}
              onKeyDown={event => { if (event.key === 'Enter') void redeemCode(); }}
              autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              placeholder="Enter promotion code" aria-label="Promotion code"
              className="min-w-0 flex-1 rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 font-mono text-sm font-bold uppercase outline-none focus:border-primary" />
            <button type="button" onClick={() => void redeemCode()} disabled={busy || !promoCode.trim()}
              className="rounded-xl bg-[#17395C] px-5 py-3 text-sm font-black text-white disabled:opacity-50">
              Redeem
            </button>
          </div>
        </Card>

        {!isMember ? (
          <Card className="border-2 border-primary/15 bg-white p-5">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <i className="fa-solid fa-crown text-xl" />
            </div>
            <h3 className="text-center text-xl font-black">Choose your membership</h3>
            <p className="mx-auto mt-2 max-w-xs text-center text-sm leading-5 text-iosGray">
              Unlock unlimited players, every match format, and match exports.
            </p>

            <div className="my-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setBillingInterval('month')}
                className={`relative rounded-2xl border-2 p-4 text-left transition-colors ${billingInterval === 'month' ? 'border-primary bg-primary/5' : 'border-iosDivider/30 bg-iosBg'}`}>
                <span className="block text-[10px] font-black uppercase tracking-wider text-iosGray">Monthly</span>
                <span className="mt-2 block text-2xl font-black">{formatPrice(monthlyPriceSen)}</span>
                <span className="text-xs font-semibold text-iosGray">per month</span>
              </button>
              <button type="button" onClick={() => setBillingInterval('year')}
                className={`relative rounded-2xl border-2 p-4 text-left transition-colors ${billingInterval === 'year' ? 'border-primary bg-primary/5' : 'border-iosDivider/30 bg-iosBg'}`}>
                <span className="absolute -top-2 right-2 rounded-full bg-primary px-2 py-1 text-[8px] font-black uppercase tracking-wider text-white">Best value</span>
                <span className="block text-[10px] font-black uppercase tracking-wider text-iosGray">Yearly</span>
                <span className="mt-2 block text-2xl font-black">{formatPrice(yearlyPriceSen)}</span>
                <span className="text-xs font-semibold text-iosGray">per year{yearlySavingSen > 0 ? ` · save ${formatPrice(yearlySavingSen)}` : ''}</span>
              </button>
            </div>

            <button type="button" onClick={() => void beginCheckout()} disabled={busy}
              className="w-full rounded-2xl bg-primary py-4 font-black text-white shadow-lg active:scale-[.98] disabled:opacity-50">
              {busy ? 'Preparing Billplz checkout…' : `Continue with ${billingInterval === 'year' ? `${formatPrice(yearlyPriceSen)} yearly` : `${formatPrice(monthlyPriceSen)} monthly`}`}
            </button>
          </Card>
        ) : membership.provider === 'billplz_demo' ? (
          <button type="button" onClick={() => void resetDemo()} disabled={busy}
            className="w-full py-3 text-xs font-black uppercase tracking-widest text-iosGray disabled:opacity-50">
            Reset demo membership
          </button>
        ) : null}

        {overview?.isAdmin && (
          <section className="space-y-4 rounded-[28px] border border-slate-200 bg-slate-100/70 p-3 sm:p-5" aria-labelledby="owner-controls-title">
            <div className="flex items-center gap-3 px-1">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#17395C] text-white">
                <i className="fa-solid fa-shield-halved" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Private</p>
                <h2 id="owner-controls-title" className="text-xl font-black text-[#17395C]">Owner controls</h2>
              </div>
            </div>

            <Card className="bg-white p-5">
              <h3 className="font-black">Membership prices</h3>
              <p className="mt-1 text-xs leading-4 text-iosGray">These prices control both this screen and all new Billplz bills.</p>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-iosGray">
                  Monthly price (RM)
                  <input type="number" inputMode="decimal" min="1" step="0.01" value={monthlyPrice}
                    onChange={event => setMonthlyPrice(event.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-base font-black text-black outline-none focus:border-primary" />
                </label>
                <label className="text-xs font-bold text-iosGray">
                  Yearly price (RM)
                  <input type="number" inputMode="decimal" min="1" step="0.01" value={yearlyPrice}
                    onChange={event => setYearlyPrice(event.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-base font-black text-black outline-none focus:border-primary" />
                </label>
              </div>
              <button type="button" onClick={() => void savePrices()} disabled={busy}
                className="mt-4 w-full rounded-xl bg-primary py-3 text-sm font-black text-white disabled:opacity-50 sm:w-auto sm:px-6">
                Save prices
              </button>
            </Card>

            <Card className="bg-white p-5">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                <div>
                  <h3 className="font-black">Create promotion code</h3>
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
                    className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 font-mono text-sm font-bold uppercase text-black outline-none focus:border-primary" />
                </label>
                <label className="text-xs font-bold text-iosGray">
                  Free membership (days)
                  <input type="number" inputMode="numeric" min="1" max="3650" value={newPromo.durationDays}
                    onChange={event => setNewPromo(current => ({ ...current, durationDays: event.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-black text-black outline-none focus:border-primary" />
                </label>
                <label className="text-xs font-bold text-iosGray">
                  Maximum uses (optional)
                  <input type="number" inputMode="numeric" min="1" max="100000" value={newPromo.maxRedemptions} placeholder="Unlimited"
                    onChange={event => setNewPromo(current => ({ ...current, maxRedemptions: event.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-black text-black outline-none focus:border-primary" />
                </label>
                <label className="text-xs font-bold text-iosGray sm:col-span-2">
                  Code expires (optional)
                  <input type="date" value={newPromo.expiresAt} min={new Date().toISOString().slice(0, 10)}
                    onChange={event => setNewPromo(current => ({ ...current, expiresAt: event.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-iosDivider/40 bg-iosBg px-4 py-3 text-sm font-bold text-black outline-none focus:border-primary sm:max-w-xs" />
                </label>
              </div>
              <button type="button" onClick={() => void addPromotion()} disabled={busy}
                className="mt-4 w-full rounded-xl bg-[#17395C] py-3 text-sm font-black text-white disabled:opacity-50 sm:w-auto sm:px-6">
                Generate promotion
              </button>

              {createdCode && (
                <div className="mt-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4">
                  <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">Copy this code now</p>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <code className="min-w-0 flex-1 break-all text-lg font-black text-emerald-950">{createdCode}</code>
                    <button type="button" onClick={() => void navigator.clipboard.writeText(createdCode)}
                      className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-black text-white">
                      <i className="fa-solid fa-copy mr-1.5" />Copy
                    </button>
                  </div>
                </div>
              )}
            </Card>

            <Card className="overflow-hidden bg-white p-0">
              <div className="border-b border-iosDivider/20 px-5 py-4">
                <h3 className="font-black">Promotion history</h3>
                <p className="mt-1 text-xs text-iosGray">Codes are shown as hints because the full values are not stored.</p>
              </div>
              {overview.promos?.length ? overview.promos.map(promo => (
                <div key={promo.id} className="border-b border-iosDivider/20 px-5 py-4 last:border-0">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-black text-[#17395C]">{promo.codeHint}</code>
                        <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${promo.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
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
                        className="shrink-0 rounded-xl border border-red-200 px-4 py-2 text-xs font-black text-red-600 disabled:opacity-50">
                        Disable
                      </button>
                    )}
                  </div>
                </div>
              )) : (
                <p className="px-5 py-8 text-center text-sm text-iosGray">No promotion codes created yet.</p>
              )}
            </Card>
          </section>
        )}

        {notice && <p role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-center text-sm font-semibold text-emerald-700">{notice}</p>}
        {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-center text-sm font-semibold text-red-600">{error}</p>}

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
              <span className="block text-sm font-black text-black">Install app</span>
              <span className="mt-0.5 block text-xs leading-5 text-iosGray">
                {isAppInstalled ? 'NTP Analytics is installed on this device.' : 'Add NTP Analytics to this device for faster access.'}
              </span>
            </span>
            <span className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-black uppercase tracking-wider ${isAppInstalled ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-primary'}`}>
              {isAppInstalled ? 'Installed' : 'Add'}
            </span>
          </button>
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
      </div>

      {checkout && (
        <div className="fixed inset-0 z-[130] flex items-end bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-6" onClick={() => !busy && setCheckout(null)}>
          <div className="w-full rounded-t-[28px] bg-white p-6 shadow-2xl sm:mx-auto sm:max-w-sm sm:rounded-[28px]" onClick={event => event.stopPropagation()}>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[.2em] text-iosGray">Billplz sandbox demo</p>
                <h3 className="mt-1 text-2xl font-black text-[#17395C]">Payment details</h3>
              </div>
              <button type="button" onClick={() => setCheckout(null)} disabled={busy} aria-label="Close demo checkout"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-iosBg text-iosGray"><i className="fa-solid fa-xmark" /></button>
            </div>
            <div className="space-y-3 rounded-2xl bg-[#F4F8FB] p-4 text-sm">
              <div className="flex justify-between gap-4"><span className="text-iosGray">Bill</span><span className="text-right font-bold">{checkout.description}</span></div>
              <div className="flex justify-between gap-4"><span className="text-iosGray">Reference</span><span className="font-mono text-xs font-bold">{checkout.id.slice(0, 18)}</span></div>
              <div className="flex justify-between gap-4 border-t border-slate-200 pt-3"><span className="font-bold">Total</span><span className="text-xl font-black">RM {(checkout.amount / 100).toFixed(2)}</span></div>
            </div>
            <div className="my-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold leading-4 text-amber-800">
              DEMO: pressing Pay simulates Billplz’s signed server callback. No payment details are requested.
            </div>
            <button type="button" onClick={() => void completeCheckout()} disabled={busy}
              className="w-full rounded-2xl bg-[#17395C] py-4 font-black text-white shadow-lg active:scale-[.98] disabled:opacity-50">
              {busy ? 'Confirming demo payment…' : `Pay RM ${(checkout.amount / 100).toFixed(2)} (Demo)`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MembershipView;

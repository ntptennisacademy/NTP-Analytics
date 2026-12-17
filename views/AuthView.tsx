import { SegmentedControl } from '../components/UI';
import React from 'react';
import { motion } from 'motion/react';
import { supabase } from '../supabaseClient';
import { sendResetEmail } from '../passwordReset';
import analyticsLogo from '../assets/Logo.png';
import LegalLinks from '../components/LegalLinks';
import { safeUserError } from '../errorMessages';

interface AuthViewProps {
  onAuthSuccess: () => void;
  /** Why an automatic sign-in from the NTP Superapp did not go through. */
  handoffError?: string;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthSuccess, handoffError }) => {
  const [mode, setMode] = React.useState<'signIn' | 'signUp' | 'forgot'>('signIn');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [referralCode, setReferralCode] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');

  // A failed hand-off drops the coach here; say why instead of showing a bare
  // form. Submitting clears it, as it does any other error.
  React.useEffect(() => {
    if (handoffError) setError(handoffError);
  }, [handoffError]);

  const changeMode = (next: 'signIn' | 'signUp' | 'forgot') => {
    setMode(next);
    setPassword('');
    setConfirmPassword('');
    if (next !== 'signUp') setReferralCode('');
    setError('');
    setNotice('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setError('');
    setNotice('');

    if (mode === 'signUp') {
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (password.length < 8) {
        setError('Use at least 8 characters for your password.');
        return;
      }
      if (referralCode && !/^[A-Z0-9]{7}$/.test(referralCode)) {
        setError('Referral codes must contain 7 letters or numbers.');
        return;
      }
    }

    if (mode === 'forgot') {
      setLoading(true);
      try {
        await sendResetEmail(supabase, email);
        // Always the same message: whether an address is registered is not
        // something an unauthenticated visitor should be able to probe.
        setNotice('If that email has an account, a reset link is on its way. Check your inbox and spam folder.');
      } catch (cause) {
        setError(safeUserError(cause, 'Could not send the reset email. Please try again.'));
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signIn') {
        const result = await supabase.auth.signInWithPassword({
          email: email.trim(), password,
        });
        if (result.error) throw result.error;
        onAuthSuccess();
        return;
      }

      const result = await supabase.auth.signUp({
        email: email.trim(), password,
        options: {
          emailRedirectTo: window.location.origin,
          data: referralCode ? { analytics_referral_code: referralCode } : undefined,
        },
      });

      // Use the same response for new and existing addresses. This prevents
      // the sign-up form from becoming an account-enumeration endpoint.
      if (result.error?.code === 'user_already_exists' ||
          result.error?.code === 'email_exists' ||
          (result.data.user?.identities?.length === 0 && !result.data.session)) {
        setPassword('');
        setConfirmPassword('');
        setNotice('Check your email to confirm your account. If you already have an account, sign in or use "Forgot password?".');
        return;
      }
      if (result.error) throw result.error;
      if (result.data.session) {
        onAuthSuccess();
      } else {
        setPassword('');
        setConfirmPassword('');
        setNotice('Check your email to confirm your account, then sign in. If you already have an account, sign in instead.');
      }
    } catch (cause) {
      setError(safeUserError(cause, 'Could not complete authentication. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-screen">
      <motion.div
        initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="auth-panel"
      >
        <div className="auth-heading">
          <div className="w-[75px] h-[75px] bg-white rounded-2xl mx-auto flex items-center justify-center mb-4 overflow-hidden shadow-sm ring-1 ring-slate-200">
            <img
              src={analyticsLogo}
              alt="NTP Analytics"
              className="h-full w-full object-cover"
            />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">NTP Analytics</h1>
          <p className="text-iosGray text-sm mt-1">Tennis Analytics & Tracking</p>
        </div>
        <div className="p-5 sm:p-8">
          {mode === 'forgot' ? <h2 className="text-lg font-semibold mb-2">Reset password</h2> :
            <SegmentedControl ariaLabel="Account access" className="mb-4"
              options={[{label: 'Sign in', value: 'signIn'}, {label: 'Sign up', value: 'signUp'}]}
              value={mode} onChange={(value: 'signIn' | 'signUp') => changeMode(value)}/>}
          <p className="text-sm text-iosGray leading-relaxed mb-5">
            {mode === 'forgot'
              ? 'Enter your email and we will send you a link to set a new password.'
              : mode === 'signIn'
                ? 'Sign in to continue to NTP Analytics.'
                : 'Create an account to start using NTP Analytics.'}
          </p>
          {error && <p role="alert" className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm mb-5">{error}</p>}
          {notice && <p role="status" className="bg-blue-50 border border-blue-200 text-blue-900 p-4 rounded-2xl text-sm mb-5">{notice}</p>}
          <form onSubmit={submit} className="space-y-5">
            <label className="block text-sm font-semibold text-slate-700">
              Email address
              <input type="email" autoComplete="email" required value={email}
                onChange={event => setEmail(event.target.value)} disabled={loading}
                className="block mt-2 w-full px-4 py-3.5 bg-iosBg rounded-xl font-normal text-[#1C1C1E] text-base outline-none focus:ring-2 focus:ring-[#0F5CCE]" />
            </label>
            {mode !== 'forgot' && <label className="block text-sm font-semibold text-slate-700">
              Password
              <input type="password" autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'} required value={password}
                onChange={event => setPassword(event.target.value)} disabled={loading}
                className="block mt-2 w-full px-4 py-3.5 bg-iosBg rounded-xl font-normal text-[#1C1C1E] text-base outline-none focus:ring-2 focus:ring-[#0F5CCE]" />
            </label>}
            {mode === 'signUp' && <label className="block text-sm font-semibold text-slate-700">
              Confirm password
              <input type="password" autoComplete="new-password" required value={confirmPassword}
                onChange={event => setConfirmPassword(event.target.value)} disabled={loading}
                className="block mt-2 w-full px-4 py-3.5 bg-iosBg rounded-xl font-normal text-[#1C1C1E] text-base outline-none focus:ring-2 focus:ring-[#0F5CCE]" />
            </label>}
            {mode === 'signUp' && <label className="block text-sm font-semibold text-slate-700">
              Referral code <span className="normal-case tracking-normal text-iosGray">(optional)</span>
              <input type="text" autoComplete="off" inputMode="text" maxLength={7} value={referralCode}
                onChange={event => setReferralCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                disabled={loading} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                placeholder="7-character code"
                className="block mt-2 w-full px-4 py-3.5 bg-iosBg rounded-xl font-normal text-[#1C1C1E] text-base font-mono font-bold uppercase tracking-widest outline-none focus:ring-2 focus:ring-[#0F5CCE]" />
              <span className="mt-2 block text-[11px] font-medium normal-case tracking-normal text-[#8E8E93]">
                A friend’s code can only be entered while creating your account.
              </span>
            </label>}
            <button type="submit" disabled={loading}
              className="w-full py-3.5 bg-primary text-white font-semibold rounded-2xl disabled:opacity-50">
              {loading
                ? 'Please wait…'
                : mode === 'forgot' ? 'Send reset link'
                : mode === 'signIn' ? 'Sign in'
                : 'Create account'}
            </button>
          </form>
          {mode === 'signIn' && <p className="text-center text-sm text-iosGray mt-5">
            <button type="button" className="text-primary font-semibold min-h-11" onClick={() => changeMode('forgot')}>
              Forgot password?
            </button>
          </p>}
          {mode === 'forgot' && <p className="text-center text-sm text-iosGray mt-5">
            <button type="button" className="text-primary font-semibold min-h-11" onClick={() => changeMode('signIn')}>
              Back to sign in
            </button>
          </p>}
          {mode === 'signUp' && <p className="text-center text-sm text-iosGray mt-5">
            Already have an account?{' '}
            <button type="button" className="text-primary font-semibold min-h-11" onClick={() => changeMode('signIn')}>Sign in instead</button>
          </p>}
          <LegalLinks className="mt-6 border-t border-[#C6C6C8]/30 pt-5 text-[#6B7280]" />
          {mode === 'signUp' && (
            <p className="mt-3 text-center text-[11px] leading-4 text-[#6B7280]">
              By creating an account, you agree to the Terms and acknowledge the Privacy Notice.
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
};

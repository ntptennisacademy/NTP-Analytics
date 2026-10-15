import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';

export type InstallPlatform = 'ios' | 'android' | 'desktop';

export interface PromptPreference {
  dismissals: number;
  lastShownAt: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallContextValue {
  isInstalled: boolean;
  openInstallPrompt: () => void;
  setAutomaticPromptEnabled: (enabled: boolean) => void;
}

interface AutomaticPromptOptions {
  enabled: boolean;
  installed: boolean;
  preference: PromptPreference;
  now: number;
  shownThisSession: boolean;
}

export const MAX_AUTOMATIC_DISMISSALS = 3;
export const PROMPT_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
const PROMPT_DELAY_MS = 3500;
const PREFERENCE_KEY = 'ntp-analytics-pwa-install-prompt';
const SESSION_KEY = 'ntp-analytics-pwa-install-prompt-shown';

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export function detectInstallPlatform(
  userAgent: string,
  platform = '',
  maxTouchPoints = 0,
): InstallPlatform {
  const isIPadDesktopMode = platform === 'MacIntel' && maxTouchPoints > 1;
  if (/iphone|ipad|ipod/i.test(userAgent) || isIPadDesktopMode) return 'ios';
  if (/android/i.test(userAgent)) return 'android';
  return 'desktop';
}

export function shouldShowAutomaticPrompt({
  enabled,
  installed,
  preference,
  now,
  shownThisSession,
}: AutomaticPromptOptions): boolean {
  if (!enabled || installed || shownThisSession) return false;
  if (preference.dismissals >= MAX_AUTOMATIC_DISMISSALS) return false;
  return preference.lastShownAt === 0 || now - preference.lastShownAt >= PROMPT_COOLDOWN_MS;
}

function readPreference(): PromptPreference {
  try {
    const stored = window.localStorage.getItem(PREFERENCE_KEY);
    if (!stored) return { dismissals: 0, lastShownAt: 0 };
    const parsed = JSON.parse(stored) as Partial<PromptPreference>;
    return {
      dismissals: Number.isFinite(parsed.dismissals) ? Math.max(0, Number(parsed.dismissals)) : 0,
      lastShownAt: Number.isFinite(parsed.lastShownAt) ? Math.max(0, Number(parsed.lastShownAt)) : 0,
    };
  } catch {
    return { dismissals: 0, lastShownAt: 0 };
  }
}

function writePreference(preference: PromptPreference): void {
  try {
    window.localStorage.setItem(PREFERENCE_KEY, JSON.stringify(preference));
  } catch {
    // The install flow remains usable when storage is unavailable.
  }
}

function isRunningInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || navigatorWithStandalone.standalone === true;
}

export const PwaInstallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isInstalled, setIsInstalled] = useState(isRunningInstalled);
  const [automaticPromptEnabled, setAutomaticPromptEnabled] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const [automaticPrompt, setAutomaticPrompt] = useState(false);
  const [installing, setInstalling] = useState(false);

  const platform = useMemo(
    () => detectInstallPlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
    [],
  );

  useEffect(() => {
    const displayMode = window.matchMedia('(display-mode: standalone)');
    const refreshInstalledState = () => setIsInstalled(isRunningInstalled());
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const markInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setPromptOpen(false);
    };

    window.addEventListener('beforeinstallprompt', captureInstallPrompt);
    window.addEventListener('appinstalled', markInstalled);
    displayMode.addEventListener?.('change', refreshInstalledState);
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
      window.removeEventListener('appinstalled', markInstalled);
      displayMode.removeEventListener?.('change', refreshInstalledState);
    };
  }, []);

  useEffect(() => {
    if (!automaticPromptEnabled || isInstalled) return;

    const preference = readPreference();
    let shownThisSession = false;
    try {
      shownThisSession = window.sessionStorage.getItem(SESSION_KEY) === '1';
    } catch {
      // Continue with the persisted dismissal policy when session storage is blocked.
    }
    if (!shouldShowAutomaticPrompt({
      enabled: automaticPromptEnabled,
      installed: isInstalled,
      preference,
      now: Date.now(),
      shownThisSession,
    })) return;

    const timer = window.setTimeout(() => {
      const now = Date.now();
      writePreference({ ...preference, lastShownAt: now });
      try {
        window.sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        // A session marker is optional when storage is blocked.
      }
      setAutomaticPrompt(true);
      setPromptOpen(true);
    }, PROMPT_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [automaticPromptEnabled, isInstalled]);

  const recordDismissal = useCallback(() => {
    const preference = readPreference();
    writePreference({
      dismissals: Math.min(MAX_AUTOMATIC_DISMISSALS, preference.dismissals + 1),
      lastShownAt: Date.now(),
    });
  }, []);

  const closePrompt = useCallback(() => {
    if (automaticPrompt) recordDismissal();
    setPromptOpen(false);
    setAutomaticPrompt(false);
  }, [automaticPrompt, recordDismissal]);

  const openInstallPrompt = useCallback(() => {
    if (isRunningInstalled()) {
      setIsInstalled(true);
      return;
    }
    setAutomaticPrompt(false);
    setPromptOpen(true);
  }, []);

  const requestNativeInstall = useCallback(async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') {
        setPromptOpen(false);
        setAutomaticPrompt(false);
      } else {
        closePrompt();
      }
    } catch {
      // If the browser's native prompt fails, keep the sheet open and show
      // the platform-specific manual installation steps instead.
      setDeferredPrompt(null);
    } finally {
      setInstalling(false);
    }
  }, [closePrompt, deferredPrompt]);

  const contextValue = useMemo<PwaInstallContextValue>(() => ({
    isInstalled,
    openInstallPrompt,
    setAutomaticPromptEnabled,
  }), [isInstalled, openInstallPrompt]);

  return (
    <PwaInstallContext.Provider value={contextValue}>
      {children}
      <PwaInstallPrompt
        open={promptOpen && !isInstalled}
        automatic={automaticPrompt}
        platform={platform}
        canInstallNatively={Boolean(deferredPrompt)}
        installing={installing}
        onInstall={requestNativeInstall}
        onDismiss={closePrompt}
      />
    </PwaInstallContext.Provider>
  );
};

export function usePwaInstall(): PwaInstallContextValue {
  const value = useContext(PwaInstallContext);
  if (!value) throw new Error('usePwaInstall must be used within PwaInstallProvider');
  return value;
}

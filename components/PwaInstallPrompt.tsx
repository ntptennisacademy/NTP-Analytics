import React from 'react';
import type { InstallPlatform } from '../pwaInstall';

interface PwaInstallPromptProps {
  open: boolean;
  automatic: boolean;
  platform: InstallPlatform;
  canInstallNatively: boolean;
  installing: boolean;
  onInstall: () => void;
  onDismiss: () => void;
}

const instructions: Record<InstallPlatform, string[]> = {
  ios: [
    'Open this page in Safari.',
    'Tap the Share button or Page Menu in the toolbar.',
    'Choose “Add to Home Screen”, then tap “Add”.',
  ],
  android: [
    'Open your browser menu (usually ⋮) or the Share menu.',
    'Choose “Install app” or “Add to Home screen”.',
    'Confirm to place NTP Analytics on your Home Screen.',
  ],
  desktop: [
    'Look for the install icon in the address bar.',
    'Or open the browser menu and choose “Install NTP Analytics”.',
    'Confirm the installation.',
  ],
};

export const PwaInstallPrompt: React.FC<PwaInstallPromptProps> = ({
  open,
  automatic,
  platform,
  canInstallNatively,
  installing,
  onInstall,
  onDismiss,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/45 p-3 sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onDismiss();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
        className="w-full max-w-md overflow-hidden rounded-[28px] bg-white shadow-2xl"
      >
        <div className="bg-gradient-to-br from-blue-700 to-blue-500 px-6 pb-7 pt-6 text-white">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <i className="fa-solid fa-arrow-down-to-bracket text-2xl" aria-hidden="true" />
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
              aria-label="Close install prompt"
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          </div>
          <h2 id="pwa-install-title" className="text-2xl font-black tracking-tight">
            Add NTP Analytics to your Home Screen
          </h2>
          <p className="mt-2 text-sm font-medium leading-6 text-blue-50">
            Open it faster in a full-screen app experience, without searching for the website each time.
          </p>
        </div>

        <div className="px-6 py-6">
          {canInstallNatively ? (
            <div className="rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
              Your browser can install NTP Analytics automatically on this device.
            </div>
          ) : (
            <ol className="space-y-4">
              {instructions[platform].map((instruction, index) => (
                <li key={instruction} className="flex gap-3 text-sm leading-6 text-slate-700">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-black text-blue-700">
                    {index + 1}
                  </span>
                  <span>{instruction}</span>
                </li>
              ))}
            </ol>
          )}

          {!canInstallNatively && platform === 'android' && (
            <p className="mt-4 text-xs leading-5 text-slate-400">
              Menu wording varies between Chrome, Samsung Internet, Huawei Browser, Mi Browser and other Android browsers.
            </p>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
            {canInstallNatively ? (
              <button
                type="button"
                onClick={onInstall}
                disabled={installing}
                className="min-h-12 flex-1 rounded-xl bg-blue-600 px-5 py-3 text-sm font-black text-white transition hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
              >
                {installing ? 'Opening install…' : 'Install app'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onDismiss}
                className="min-h-12 flex-1 rounded-xl bg-blue-600 px-5 py-3 text-sm font-black text-white transition hover:bg-blue-700"
              >
                Got it
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-12 flex-1 rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
            >
              {automatic ? 'Maybe later' : 'Close'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

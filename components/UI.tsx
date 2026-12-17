import React from 'react';
import analyticsLogo from '../assets/Logo.png';

interface SegmentedControlProps<T> {
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}

export function SegmentedControl<T extends string | number>({ options, value, onChange, className = "", ariaLabel = 'Choose an option' }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className={`flex bg-[#e4e6ed] p-1 rounded-xl w-full ${className}`}>
      {options.map((opt) => (
        <button
          type="button"
          key={opt.value}
          onClick={() => onChange(opt.value)}
          aria-pressed={value === opt.value}
          className={`flex-1 min-h-9 py-1.5 text-[0.835rem] font-semibold rounded-[9px] transition-colors ${
            value === opt.value
              ? 'bg-white text-black shadow-sm'
              : 'text-slate-600'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, className = "", ...props }) => (
  <div {...props} className={`surface bg-iosCard rounded-2xl shadow-sm border border-iosDivider/20 overflow-hidden ${className}`}>
    {children}
  </div>
);

export const Header: React.FC<{ title: string; leftAction?: React.ReactNode; rightAction?: React.ReactNode }> = ({ title, leftAction, rightAction }) => (
  <header className="glass-header sticky top-0 z-40 bg-iosBg/85 px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-md sm:px-6 lg:px-8 lg:pt-5">
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(4.5rem,1fr)_auto_minmax(4.5rem,1fr)] items-center">
      <div className="flex min-w-0 items-center justify-start text-primary">
        {leftAction}
      </div>
      <h1 className="px-2 text-center text-lg tracking-tight font-semibold text-black">{title}</h1>
      <div className="flex min-w-0 items-center justify-end text-2xl text-primary">
        {rightAction}
      </div>
    </div>
  </header>
);

export const NTPMatchTrackLogo: React.FC<{ className?: string; size?: number; variant?: 'long' | 'short' }> = ({ className = "", size = 16, variant = 'short' }) => {
  if (variant === 'long') {
    return (
      <div
        className={`text-primary font-black italic uppercase tracking-tighter leading-none whitespace-nowrap ${className}`}
        style={{ fontSize: size, fontFamily: 'Arial Black, sans-serif' }}
      >
        NEXT TENNIS PRO
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden ${className}`}
      style={{ width: size * 6.75, height: size * 3 }}
    >
      <img
        src={analyticsLogo}
        alt="NTP Analytics"
        className="h-full w-full object-cover object-center mix-blend-multiply"
      />
    </div>
  );
};

export const SectionLabel: React.FC<{children: React.ReactNode}> = ({children}) => (
  <h2 className="ml-1 mb-2 text-base tracking-tight font-semibold">{children}</h2>
);

import React from 'react';

interface MembershipPromptProps {
  title: string;
  description: string;
  icon?: string;
  onClose: () => void;
  onViewMembership: () => void;
}

const MembershipPrompt: React.FC<MembershipPromptProps> = ({
  title,
  description,
  icon = 'fa-crown',
  onClose,
  onViewMembership,
}) => (
  <div
    className="fixed inset-0 z-[160] flex items-end bg-black/55 backdrop-blur-sm sm:items-center sm:justify-center sm:p-6"
    onClick={onClose}
  >
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-prompt-title"
      className="w-full rounded-t-[30px] bg-white p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-[30px]"
      onClick={event => event.stopPropagation()}
    >
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-xl text-primary">
        <i className={`fa-solid ${icon}`} aria-hidden="true" />
      </div>
      <p className="text-center text-[10px] font-black uppercase tracking-[0.2em] text-primary">Member feature</p>
      <h2 id="member-prompt-title" className="mt-2 text-center text-2xl font-black text-[#17395C]">{title}</h2>
      <p className="mx-auto mt-3 max-w-sm text-center text-sm leading-6 text-iosGray">{description}</p>
      <button type="button" onClick={onViewMembership}
        className="mt-6 w-full rounded-2xl bg-primary py-4 text-sm font-black text-white shadow-lg active:scale-[0.98]">
        View membership
      </button>
      <button type="button" onClick={onClose}
        className="mt-2 w-full py-3 text-xs font-black uppercase tracking-widest text-iosGray">
        Not now
      </button>
    </section>
  </div>
);

export default MembershipPrompt;

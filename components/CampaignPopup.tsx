import React from 'react';
import { campaignImageUrl, type CampaignSummary } from '../membership';

interface CampaignPopupProps {
  campaign: CampaignSummary;
  onClose: () => void;
}

const CampaignPopup: React.FC<CampaignPopupProps> = ({ campaign, onClose }) => {
  const closeButton = React.useRef<HTMLButtonElement>(null);
  const imageUrl = campaignImageUrl(campaign.imagePath);

  React.useEffect(() => {
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[150] flex items-end bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="campaign-popup-title"
        aria-describedby="campaign-popup-message"
        className="w-full rounded-t-[30px] bg-white p-6 shadow-xl sm:mx-auto sm:max-w-md sm:rounded-[30px] sm:p-7"
        onClick={event => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-xl text-primary">
            <i className="fa-solid fa-bullhorn" aria-hidden="true" />
          </div>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            className="flex min-h-10 items-center justify-center gap-2 rounded-full bg-iosBg px-3 text-sm font-bold text-iosGray outline-none focus:ring-2 focus:ring-primary"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        {imageUrl && (
          <img
            src={imageUrl}
            alt={campaign.imageAlt ?? ''}
            className="mt-5 max-h-64 w-full rounded-2xl bg-iosBg object-cover"
          />
        )}
        <p className="mt-5 text-xs font-semibold tracking-normal text-primary">NTP update</p>
        <h2 id="campaign-popup-title" className="mt-1 text-2xl font-bold tracking-tight text-[#17395C]">
          {campaign.title}
        </h2>
        <p id="campaign-popup-message" className="mt-3 whitespace-pre-line text-sm leading-6 text-iosGray">
          {campaign.message}
        </p>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
          {campaign.ctaLabel && campaign.ctaUrl && (
            <a
              href={campaign.ctaUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="flex min-h-12 flex-1 items-center justify-center rounded-2xl bg-primary px-5 py-3 text-center text-sm font-semibold text-white"
            >
              {campaign.ctaLabel}
              <i className="fa-solid fa-arrow-up-right-from-square ml-2 text-xs" aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 flex-1 rounded-2xl bg-iosBg px-5 py-3 text-sm font-semibold text-[#17395C]"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
};

export default CampaignPopup;

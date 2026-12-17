import React from 'react';

interface LegalLinksProps {
  className?: string;
}

const LegalLinks: React.FC<LegalLinksProps> = ({ className = '' }) => (
  <nav aria-label="Legal and accessibility" className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs ${className}`}>
    <a className="inline-flex min-h-9 items-center underline underline-offset-2 hover:text-primary" href="/privacy.html" target="_blank" rel="noreferrer">Privacy</a>
    <a className="inline-flex min-h-9 items-center underline underline-offset-2 hover:text-primary" href="/terms.html" target="_blank" rel="noreferrer">Terms</a>
    <a className="inline-flex min-h-9 items-center underline underline-offset-2 hover:text-primary" href="/cookies.html" target="_blank" rel="noreferrer">Cookies &amp; storage</a>
    <a className="inline-flex min-h-9 items-center underline underline-offset-2 hover:text-primary" href="/accessibility.html" target="_blank" rel="noreferrer">Accessibility</a>
  </nav>
);

export default LegalLinks;

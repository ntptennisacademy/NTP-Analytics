import React from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { NTPMatchTrackLogo } from './UI';

export function LibraryHeader({ title, action, query, setQuery, children }: {
  title: string;
  action: React.ReactNode;
  query: string;
  setQuery: (value: string) => void;
  children?: React.ReactNode;
}) {
  const [searching, setSearching] = React.useState(false);
  const toggle = React.useRef<HTMLButtonElement>(null);
  const close = () => {
    setQuery('');
    setSearching(false);
    toggle.current?.focus();
  };
  return (
    <header className="glass-header sticky top-0 z-40 bg-iosBg/85 backdrop-blur-xl">
      <div className="library-width space-y-3 pb-3">
        <div className="flex items-center gap-1">
          <NTPMatchTrackLogo size={11} className="lg:hidden shrink-0 -ml-2" />
          <h1 className="mr-auto text-[clamp(1.45rem,6.4vw,2rem)] font-bold tracking-[-0.04em]">{title}</h1>
          <button type="button" ref={toggle} aria-label={'Search ' + title.toLowerCase()} aria-expanded={searching}
            className="icon-control" onClick={() => searching ? close() : setSearching(true)}>
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true"/>
          </button>
          {action}
        </div>
        {searching && <div className="flex items-center gap-3">
          <input type="search" autoFocus className="min-w-0 flex-1 rounded-xl bg-white px-3 h-11" value={query}
            placeholder={title === 'Matches' ? 'Player, round or location' : 'Player or team'}
            aria-label={'Search ' + title.toLowerCase()} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') close(); }}/>
          <button type="button" className="text-primary font-medium min-h-11" onClick={close}>Cancel</button>
        </div>}
        {children}
      </div>
    </header>
  );
}

export const SwipeRow: React.FC<{
  children: React.ReactNode;
  label: string;
  onOpen: () => void;
  onDelete: () => void;
}> = ({ children, label, onOpen, onDelete }) => {
  const [open, setOpen] = React.useState(false);
  const reduce = useReducedMotion();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const remove = React.useRef<HTMLButtonElement>(null);
  const width = 88;
  const dragged = React.useRef(false);
  const x = useMotionValue(0);
  const settle = (expanded: boolean, velocity = 0) => {
    setOpen(expanded);
    animate(x, expanded ? -width : 0, reduce ? { duration: 0 } : {
      type: 'spring', stiffness: 550, damping: 47, velocity,
    });
  };
  const close = () => {
    settle(false);
    trigger.current?.focus({ preventScroll: true });
  };
  return (
    <div className="swipe-row" onKeyDown={e => { if (open && e.key === 'Escape') close(); }}
      onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) settle(false); }}
      onPointerDownCapture={() => { dragged.current = false; }}
      onClickCapture={e => {
        if (e.detail && dragged.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}>
      <motion.div className="relative bg-white touch-pan-y select-none"
        drag="x" dragConstraints={{ left: -width, right: 0 }} dragElastic={0.08} dragMomentum={false}
        style={{x}} onDragStart={() => { dragged.current = true; }}
        onDragEnd={(_, {velocity}) => {
          settle(x.get() + velocity.x * 0.16 < -width / 2, velocity.x);
        }}>
        <button type="button" className="row-content" onClick={() => open ? close() : onOpen()}>
          {children}
        </button>
        <button ref={trigger} type="button" className="row-options" aria-expanded={open}
          aria-label={'Delete options for ' + label} onClick={() => {
            if (open) close();
            else {
              settle(true);
              requestAnimationFrame(() => remove.current?.focus({ preventScroll: true }));
            }
          }}>
          <i aria-hidden="true" className={open ? 'fa-solid fa-xmark' : 'fa-solid fa-ellipsis'} />
        </button>
      </motion.div>
      <button type="button" ref={remove} className="row-delete" style={{ width }} disabled={!open} aria-hidden={!open}
        onClick={() => {
          if (window.confirm('Delete ' + label + '? This cannot be undone.')) onDelete();
          else close();
        }}>
        <i aria-hidden="true" className="fa-solid fa-trash-can"/>Delete
      </button>
    </div>
  );
}

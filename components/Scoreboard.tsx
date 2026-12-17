import React from 'react';
import type { MatchConfig } from '../types';
import type { CurrentScore } from '../logic/tennisLogic';

export function Scoreboard({score, config, completed, date, names, compact = false}: {
  score: CurrentScore;
  config: MatchConfig;
  completed: boolean;
  date?: string;
  names: string[];
  compact?: boolean;
}) {
  const sets = [...score.setHistory];
  const playing = !completed && !score.isMatchOver;
  if (!score.isMatchOver && (playing || score.p1Games || score.p2Games)) {
    sets.push({p1: score.p1Games, p2: score.p2Games});
  }
  const {courtSurface, matchType, round} = config;
  return (
    <>
      <span className={compact ? "flex items-center gap-2.5" : "flex items-center gap-2.5 pr-8"}>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold tracking-tight leading-5">
            {date ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Match'}
          </span>
          <span className="mt-0.5 block truncate text-[0.8125rem] text-iosGray">{matchType || 'Singles'} · {courtSurface}{round && ' · ' + round}</span>
        </span>
        <span className={completed ? 'match-status' : 'match-status ongoing'}>
          {completed ? 'Completed' : 'In progress'}
        </span>
      </span>
      <span className="score-grid" style={{gridTemplateColumns: 'minmax(0,1fr)' + (sets.length ? ' repeat(' + sets.length + ', minmax(1.55rem, 8%))' : '')}}>
        <span className="sr-only">Set scores</span>
        {sets.map((_, i) => <span key={i} style={{gridColumn: i+2}} className="set-label">S{i+1}</span>)}
        {names.map((name, row) => (
          <React.Fragment key={row}>
            <span className="flex items-center gap-2.5 min-w-0" style={{gridColumn: 1, gridRow: row+2}}>
              <span aria-hidden="true" className={row ? 'initial alternate' : 'initial'}>{name[0]}</span>
              <span className={compact ? "break-words min-w-0 font-semibold tracking-tight" : "truncate font-semibold tracking-tight"} title={name}>{name}</span>
            </span>
            {sets.map(({p1, p2}, i) => {
              const current = playing && i === sets.length-1;
              return <span key={i} className={current ? 'set-score current' : 'set-score'}
                style={{gridColumn: i+2, gridRow: row+2, fontWeight: current || (row ? p2 > p1 : p1 > p2) ? 700 : 400}}>
                <span className="sr-only">Set {i+1}, </span>{row ? p2 : p1}
              </span>;
            })}
          </React.Fragment>
        ))}
      </span>
    </>
  );
}

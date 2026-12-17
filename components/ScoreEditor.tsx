import React from 'react';
import type { MatchConfig, ScoreSnapshot } from '../types';

interface ScoreEditorProps {
  config: MatchConfig;
  score: ScoreSnapshot;
  participants: Array<{ id: string; name: string }>;
  sideOneLabel: string;
  sideTwoLabel: string;
  onChange: (score: ScoreSnapshot) => void;
}

const REGULAR_POINTS = ['0', '15', '30', '40', 'Ad'];

export function isValidScoreSnapshot(score: ScoreSnapshot, config: MatchConfig) {
  if (!Number.isInteger(score.p1Games) || !Number.isInteger(score.p2Games)) return false;
  if (score.p1Games < 0 || score.p2Games < 0) return false;
  if (!participantsFor(config).includes(score.servingPlayerId)) return false;
  if (score.isTieBreak) {
    return /^\d+$/.test(score.p1Points) && /^\d+$/.test(score.p2Points);
  }
  if (!REGULAR_POINTS.includes(score.p1Points) || !REGULAR_POINTS.includes(score.p2Points)) return false;
  if (!config.adScoring && (score.p1Points === 'Ad' || score.p2Points === 'Ad')) return false;
  if (score.p1Points === 'Ad') return score.p2Points === '40';
  if (score.p2Points === 'Ad') return score.p1Points === '40';
  return true;
}

function participantsFor(config: MatchConfig) {
  return [config.p1Id, config.p2Id, config.p3Id, config.p4Id].filter((id): id is string => Boolean(id));
}

const ScoreEditor: React.FC<ScoreEditorProps> = ({
  config,
  score,
  participants,
  sideOneLabel,
  sideTwoLabel,
  onChange,
}) => {
  const updateGames = (side: 'p1' | 'p2', value: number) => {
    const next = {
      ...score,
      [side === 'p1' ? 'p1Games' : 'p2Games']: Math.max(0, Math.min(99, value || 0)),
    };
    const tieBreak = config.tieBreak
      && next.p1Games === config.gamesPerSet
      && next.p2Games === config.gamesPerSet;
    onChange({
      ...next,
      p1Points: tieBreak ? (score.isTieBreak ? score.p1Points : '0') : (score.isTieBreak ? '0' : score.p1Points),
      p2Points: tieBreak ? (score.isTieBreak ? score.p2Points : '0') : (score.isTieBreak ? '0' : score.p2Points),
      isTieBreak: tieBreak,
      isSuperTieBreak: false,
    });
  };

  const pointOptions = config.adScoring ? REGULAR_POINTS : REGULAR_POINTS.slice(0, 4);
  const invalid = !isValidScoreSnapshot(score, config);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[1fr_88px_88px] items-center gap-2 text-center">
        <span />
        <span className="text-xs font-semibold tracking-normal text-iosGray">Games</span>
        <span className="text-xs font-semibold tracking-normal text-iosGray">Points</span>

        <span className="min-w-0 truncate text-left text-sm font-bold">{sideOneLabel}</span>
        <input
          aria-label={`${sideOneLabel} games`}
          type="number"
          min="0"
          max="99"
          value={score.p1Games}
          onChange={event => updateGames('p1', Number(event.target.value))}
          className="w-full rounded-lg bg-iosBg tabular-nums px-2 py-2.5 text-center text-lg font-semibold outline-none focus:ring-1 focus:ring-primary"
        />
        {score.isTieBreak ? (
          <input
            aria-label={`${sideOneLabel} tie-break points`}
            type="number"
            min="0"
            max="99"
            value={score.p1Points}
            onChange={event => onChange({ ...score, p1Points: String(Math.max(0, Number(event.target.value) || 0)) })}
            className="w-full rounded-lg bg-iosBg tabular-nums px-2 py-2.5 text-center text-lg font-semibold outline-none focus:ring-1 focus:ring-primary"
          />
        ) : (
          <select
            aria-label={`${sideOneLabel} points`}
            value={score.p1Points}
            onChange={event => onChange({ ...score, p1Points: event.target.value })}
            className="w-full rounded-lg bg-iosBg tabular-nums px-2 py-3 text-center font-bold outline-none focus:ring-1 focus:ring-primary"
          >
            {pointOptions.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        )}

        <span className="min-w-0 truncate text-left text-sm font-bold">{sideTwoLabel}</span>
        <input
          aria-label={`${sideTwoLabel} games`}
          type="number"
          min="0"
          max="99"
          value={score.p2Games}
          onChange={event => updateGames('p2', Number(event.target.value))}
          className="w-full rounded-lg bg-iosBg tabular-nums px-2 py-2.5 text-center text-lg font-semibold outline-none focus:ring-1 focus:ring-primary"
        />
        {score.isTieBreak ? (
          <input
            aria-label={`${sideTwoLabel} tie-break points`}
            type="number"
            min="0"
            max="99"
            value={score.p2Points}
            onChange={event => onChange({ ...score, p2Points: String(Math.max(0, Number(event.target.value) || 0)) })}
            className="w-full rounded-lg bg-iosBg tabular-nums px-2 py-2.5 text-center text-lg font-semibold outline-none focus:ring-1 focus:ring-primary"
          />
        ) : (
          <select
            aria-label={`${sideTwoLabel} points`}
            value={score.p2Points}
            onChange={event => onChange({ ...score, p2Points: event.target.value })}
            className="w-full rounded-lg bg-iosBg tabular-nums px-2 py-3 text-center font-bold outline-none focus:ring-1 focus:ring-primary"
          >
            {pointOptions.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        )}
      </div>

      {score.isTieBreak && (
        <p className="rounded-lg bg-primary/[0.06] px-3 py-2 text-xs font-semibold text-primary">
          Tie-break scoring is active because the current set is {config.gamesPerSet}-{config.gamesPerSet}.
        </p>
      )}

      {participants.length > 0 && <div>
        <p className="mb-2 text-xs font-semibold tracking-normal text-iosGray">Current server</p>
        <div className="grid grid-cols-2 gap-2">
          {participants.map(player => (
            <button
              type="button"
              key={player.id}
              aria-pressed={score.servingPlayerId === player.id}
              onClick={() => onChange({ ...score, servingPlayerId: player.id })}
              className={`min-w-0 rounded-xl px-3 min-h-11 text-sm font-bold transition-colors ${
                score.servingPlayerId === player.id ? 'bg-primary text-white' : 'bg-iosBg tabular-nums text-black/70'
              }`}
            >
              <span className="block truncate">{player.name}</span>
            </button>
          ))}
        </div>
      </div>}

      {invalid && participants.length > 0 && (
        <p role="alert" className="text-xs font-semibold text-red-600">
          Check the score. Advantage is only valid against 40, and a current server is required.
        </p>
      )}
    </div>
  );
};

export default ScoreEditor;

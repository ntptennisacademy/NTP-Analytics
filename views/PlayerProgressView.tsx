import React from 'react';
import { motion } from 'motion/react';
import type { Player } from '../types';
import { Card, Header } from '../components/UI';
import {
  CHART_METRICS,
  PROGRESS_METRICS,
  type DevelopmentArea,
  type PlayerProgressDashboard,
  type ProgressInsight,
  type ProgressMetricKey,
  metricValueForMatch,
} from '../logic/playerProgress';

interface PlayerProgressViewProps {
  player: Player;
  progress: PlayerProgressDashboard;
  membershipActive: boolean;
  onBack: () => void;
  onEdit: () => void;
  onUpgrade: () => void;
}

const formatChartValue = (value: number, metric: ProgressMetricKey) => {
  const definition = PROGRESS_METRICS[metric];
  return definition.unit === 'percent' ? `${Math.round(value)}%` : value.toFixed(1);
};

const EmptyState: React.FC = () => (
  <Card className="p-8 text-center bg-white border-none shadow-sm">
    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
      <i className="fa-solid fa-chart-line text-xl" aria-hidden="true" />
    </div>
    <h2 className="text-lg font-bold text-black">No completed match data yet</h2>
    <p className="mt-2 text-sm leading-6 text-iosGray">
      Complete a recorded match with this player to start building their progress profile.
    </p>
  </Card>
);

const SummaryMetric: React.FC<{ value: string | number; label: string }> = ({ value, label }) => (
  <div>
    <div className="text-xl font-black text-white">{value}</div>
    <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-white/65">{label}</div>
  </div>
);

const TrendChart: React.FC<{
  progress: PlayerProgressDashboard;
  metric: ProgressMetricKey;
}> = ({ progress, metric }) => {
  const definition = PROGRESS_METRICS[metric];
  const data = progress.snapshots
    .slice(-8)
    .map(snapshot => ({
      snapshot,
      value: metricValueForMatch(snapshot, metric),
    }))
    .filter((item): item is typeof item & { value: number } => item.value !== null);

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-2xl bg-iosBg px-6 text-center text-sm text-iosGray">
        Not enough recorded data for this metric yet.
      </div>
    );
  }

  const values = data.map(item => item.value);
  const minimum = definition.unit === 'percent' ? 0 : Math.max(0, Math.floor(Math.min(...values) - 5));
  const maximum = definition.unit === 'percent' ? 100 : Math.max(20, Math.ceil(Math.max(...values) + 5));
  const width = 320;
  const height = 160;
  const paddingX = 18;
  const paddingY = 18;
  const plotWidth = width - paddingX * 2;
  const plotHeight = height - paddingY * 2;
  const getX = (index: number) => data.length === 1
    ? width / 2
    : paddingX + (index / (data.length - 1)) * plotWidth;
  const getY = (value: number) => paddingY + ((maximum - value) / (maximum - minimum || 1)) * plotHeight;
  const points = data.map((item, index) => `${getX(index)},${getY(item.value)}`).join(' ');
  const ariaSummary = data
    .map(item => `${new Date(item.snapshot.date).toLocaleDateString()}, ${formatChartValue(item.value, metric)}`)
    .join('; ');

  return (
    <div>
      <div className="relative rounded-2xl bg-iosBg px-2 pb-2 pt-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-44 w-full overflow-visible"
          role="img"
          aria-label={`${definition.label} by match: ${ariaSummary}`}
        >
          {[0, 0.5, 1].map(position => {
            const y = paddingY + plotHeight * position;
            return <line key={position} x1={paddingX} y1={y} x2={width - paddingX} y2={y} stroke="#D1D1D6" strokeWidth="1" />;
          })}
          {data.length > 1 && (
            <motion.polyline
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.45 }}
              points={points}
              fill="none"
              stroke="#2563EB"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {data.map((item, index) => (
            <g key={item.snapshot.matchId}>
              <circle cx={getX(index)} cy={getY(item.value)} r="6" fill="white" stroke="#2563EB" strokeWidth="4" />
            </g>
          ))}
        </svg>
        <div className="grid auto-cols-fr grid-flow-col px-2">
          {data.map((item, index) => (
            <div key={item.snapshot.matchId} className="min-w-0 text-center">
              <div className="text-[10px] font-black text-black">{formatChartValue(item.value, metric)}</div>
              <div className="mt-0.5 truncate text-[9px] font-semibold uppercase text-iosGray">
                {data.length <= 5
                  ? new Date(item.snapshot.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
                  : `M${Math.max(1, progress.matches - data.length + index + 1)}`}
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-iosGray">
        Each point represents one completed match. Up to the latest eight matches are shown.
      </p>
    </div>
  );
};

const InsightRow: React.FC<{ insight: ProgressInsight }> = ({ insight }) => (
  <div className="flex gap-3 py-3 first:pt-0 last:pb-0">
    <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${insight.positive ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
      <i className={`fa-solid ${insight.positive ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'} text-xs`} aria-hidden="true" />
    </div>
    <div className="min-w-0">
      <div className="text-sm font-bold text-black">{insight.label}</div>
      <div className="mt-0.5 text-xs leading-5 text-iosGray">{insight.summary}</div>
    </div>
  </div>
);

const DevelopmentList: React.FC<{
  title: string;
  items: DevelopmentArea[];
  tone: 'strength' | 'focus';
}> = ({ title, items, tone }) => (
  <Card className="p-4 bg-white border-none shadow-sm">
    <div className="mb-3 flex items-center gap-2">
      <div className={`flex h-8 w-8 items-center justify-center rounded-full ${tone === 'strength' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
        <i className={`fa-solid ${tone === 'strength' ? 'fa-bolt' : 'fa-bullseye'} text-xs`} aria-hidden="true" />
      </div>
      <h3 className="text-sm font-black uppercase tracking-wide text-black">{title}</h3>
    </div>
    {items.length > 0 ? (
      <div className="space-y-3">
        {items.map(item => (
          <div key={item.label}>
            <div className="text-sm font-bold text-black">{item.label}</div>
            <div className="mt-0.5 text-xs text-iosGray">{item.detail}</div>
          </div>
        ))}
      </div>
    ) : (
      <p className="text-xs leading-5 text-iosGray">
        More recorded points are needed before this can be identified reliably.
      </p>
    )}
  </Card>
);

const PlayerProgressView: React.FC<PlayerProgressViewProps> = ({
  player,
  progress,
  membershipActive,
  onBack,
  onEdit,
  onUpgrade,
}) => {
  const [metric, setMetric] = React.useState<ProgressMetricKey>('pointsWon');
  const recentForm = [...progress.recentForm].reverse();

  return (
    <div className="min-h-[100dvh] bg-iosBg">
      <Header
        title={membershipActive ? 'Player Progress' : 'Player Profile'}
        leftAction={(
          <button type="button" onClick={onBack} className="flex items-center gap-1 text-base font-semibold" aria-label="Back to players">
            <i className="fa-solid fa-chevron-left text-sm" aria-hidden="true" />
            Players
          </button>
        )}
      />

      <main className="mx-auto w-full max-w-5xl space-y-5 p-4 pb-28 sm:p-6 sm:pb-28 lg:pb-8">
        <section className="overflow-hidden rounded-3xl bg-primary p-5 text-white shadow-lg shadow-primary/15">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/15 text-2xl font-black uppercase ring-1 ring-white/20">
              {player.name[0]}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-black">{player.name}</h1>
              <p className="mt-1 truncate text-sm font-semibold text-white/70">
                {player.team || 'Independent player'}
              </p>
              {membershipActive && recentForm.length > 0 && (
                <div className="mt-3 flex items-center gap-1.5" aria-label={`Recent form ${recentForm.join(', ')}`}>
                  <span className="mr-1 text-[10px] font-black uppercase tracking-wider text-white/55">Recent</span>
                  {recentForm.map((result, index) => (
                    <span
                      key={`${result}-${index}`}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black ${result === 'W' ? 'bg-white text-primary' : 'bg-black/20 text-white'}`}
                    >
                      {result}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          {membershipActive && (
            <div className="mt-5 grid grid-cols-3 gap-4 border-t border-white/15 pt-4">
              <SummaryMetric value={progress.matches} label="Matches" />
              <SummaryMetric value={`${progress.wins}-${progress.losses}`} label="Record" />
              <SummaryMetric value={progress.recordedPoints} label="Points tracked" />
            </div>
          )}
          {membershipActive && progress.matches > 0 && (
            <div className="mt-4 flex gap-4 text-xs font-semibold text-white/70">
              <span>{progress.singles} singles</span>
              <span>{progress.doubles} doubles</span>
            </div>
          )}
        </section>

        {!membershipActive ? (
          <Card className="overflow-hidden bg-white border-none shadow-sm">
            <div className="p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <i className="fa-solid fa-lock text-sm" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-xl font-black text-black">Player progress is for members</h2>
              <p className="mt-2 text-sm leading-6 text-iosGray">
                Become a member to view performance charts, match comparisons, strengths, and coaching focus areas.
              </p>
              <button
                type="button"
                onClick={onUpgrade}
                className="mt-5 min-h-11 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white transition-transform active:scale-[0.98]"
              >
                View membership
              </button>
            </div>
          </Card>
        ) : progress.matches === 0 ? <EmptyState /> : (
          <>
            <section aria-labelledby="trend-title">
              <div className="mb-3 flex items-end justify-between gap-4">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-[0.16em] text-primary">Development</div>
                  <h2 id="trend-title" className="mt-1 text-xl font-black text-black">Progress by match</h2>
                </div>
                <span className="text-xs font-semibold text-iosGray">Latest {Math.min(8, progress.matches)}</span>
              </div>
              <Card className="p-4 bg-white border-none shadow-sm">
                <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Select progress metric">
                  {CHART_METRICS.map(key => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMetric(key)}
                      aria-pressed={metric === key}
                      className={`min-h-10 rounded-xl px-2 py-2 text-xs font-bold transition-colors ${metric === key ? 'bg-primary text-white' : 'bg-iosBg text-iosGray'}`}
                    >
                      {PROGRESS_METRICS[key].shortLabel}
                    </button>
                  ))}
                </div>
                <TrendChart progress={progress} metric={metric} />
              </Card>
            </section>

            <section aria-labelledby="change-title">
              <div className="mb-3">
                <div className="text-[11px] font-black uppercase tracking-[0.16em] text-primary">Comparison</div>
                <h2 id="change-title" className="mt-1 text-xl font-black text-black">What changed</h2>
                <p className="mt-1 text-xs leading-5 text-iosGray">
                  {progress.comparisonMatches > 0
                    ? `Latest ${progress.comparisonMatches} matches compared with the previous ${progress.comparisonMatches}.`
                    : 'Four completed matches are needed before reliable improvement comparisons appear.'}
                </p>
              </div>
              {progress.comparisonMatches > 0 && (progress.improvements.length > 0 || progress.watchItems.length > 0) ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Card className="p-4 bg-white border-none shadow-sm">
                    <h3 className="mb-3 text-sm font-black uppercase tracking-wide text-emerald-600">Improved</h3>
                    {progress.improvements.length > 0
                      ? progress.improvements.map(insight => <InsightRow key={insight.metric} insight={insight} />)
                      : <p className="text-xs leading-5 text-iosGray">No meaningful positive change crossed the comparison threshold.</p>}
                  </Card>
                  <Card className="p-4 bg-white border-none shadow-sm">
                    <h3 className="mb-3 text-sm font-black uppercase tracking-wide text-amber-600">Watch</h3>
                    {progress.watchItems.length > 0
                      ? progress.watchItems.map(insight => <InsightRow key={insight.metric} insight={insight} />)
                      : <p className="text-xs leading-5 text-iosGray">No meaningful decline crossed the comparison threshold.</p>}
                  </Card>
                </div>
              ) : (
                <Card className="p-4 bg-white border-none shadow-sm">
                  <p className="text-sm leading-6 text-iosGray">
                    {progress.comparisonMatches > 0
                      ? 'Performance is broadly stable across the available comparison windows.'
                      : `Keep recording this player. ${Math.max(0, 4 - progress.matches)} more completed ${Math.max(0, 4 - progress.matches) === 1 ? 'match' : 'matches'} will unlock change analysis.`}
                  </p>
                </Card>
              )}
            </section>

            <section aria-labelledby="development-title">
              <div className="mb-3">
                <div className="text-[11px] font-black uppercase tracking-[0.16em] text-primary">Coaching view</div>
                <h2 id="development-title" className="mt-1 text-xl font-black text-black">Current development areas</h2>
                <p className="mt-1 text-xs leading-5 text-iosGray">Based on up to the latest three completed matches.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <DevelopmentList title="Strengths" items={progress.strengths} tone="strength" />
                <DevelopmentList title="Focus areas" items={progress.focusAreas} tone="focus" />
              </div>
            </section>
          </>
        )}

        <details open className="overflow-hidden rounded-2xl bg-white shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between p-4 text-sm font-bold text-black">
            Player details
            <i className="fa-solid fa-chevron-down text-xs text-iosGray" aria-hidden="true" />
          </summary>
          <div className="grid grid-cols-2 gap-4 border-t border-iosDivider/50 p-4 text-sm">
            <div><div className="text-xs font-semibold text-iosGray">UTR</div><div className="mt-1 font-bold text-black">{player.utrRating.toFixed(1)}</div></div>
            <div><div className="text-xs font-semibold text-iosGray">Hitting arm</div><div className="mt-1 font-bold text-black">{player.hittingArm}</div></div>
            <div><div className="text-xs font-semibold text-iosGray">Backhand</div><div className="mt-1 font-bold text-black">{player.backhand}</div></div>
            <div><div className="text-xs font-semibold text-iosGray">Team</div><div className="mt-1 font-bold text-black">{player.team || 'None'}</div></div>
            <button
              type="button"
              onClick={onEdit}
              className="col-span-2 mt-1 min-h-11 rounded-xl border border-primary px-4 py-3 text-sm font-bold text-primary transition-colors active:bg-primary/5"
              aria-label={`Edit ${player.name}'s details`}
            >
              Edit details
            </button>
          </div>
        </details>

        {membershipActive && (
          <p className="px-2 text-center text-[11px] leading-5 text-iosGray">
            Progress uses completed matches and recorded points only. Doubles point results are team-based; serve and error metrics belong to the selected player.
          </p>
        )}
      </main>
    </div>
  );
};

export default PlayerProgressView;

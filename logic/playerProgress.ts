import type { Match, MatchType, Point } from '../types';
import { getPlayerSide, getScoreDetails, getTeamPlayerIds } from './tennisLogic';

export type ProgressMetricKey =
  | 'pointsWon'
  | 'firstServeWon'
  | 'secondServeWon'
  | 'shortRallyWon'
  | 'longRallyWon'
  | 'winnerRate'
  | 'unforcedErrorRate';

export interface MetricDefinition {
  label: string;
  shortLabel: string;
  unit: 'percent' | 'per100';
  better: 'higher' | 'lower';
  minimumSample: number;
  comparisonThreshold: number;
}

export const PROGRESS_METRICS: Record<ProgressMetricKey, MetricDefinition> = {
  pointsWon: {
    label: 'Recorded points won', shortLabel: 'Points won', unit: 'percent', better: 'higher',
    minimumSample: 12, comparisonThreshold: 3,
  },
  firstServeWon: {
    label: 'First-serve points won', shortLabel: '1st serve', unit: 'percent', better: 'higher',
    minimumSample: 6, comparisonThreshold: 4,
  },
  secondServeWon: {
    label: 'Second-serve points won', shortLabel: '2nd serve', unit: 'percent', better: 'higher',
    minimumSample: 4, comparisonThreshold: 4,
  },
  shortRallyWon: {
    label: 'Short-rally points won', shortLabel: '0-4 shots', unit: 'percent', better: 'higher',
    minimumSample: 6, comparisonThreshold: 4,
  },
  longRallyWon: {
    label: 'Long-rally points won', shortLabel: '9+ shots', unit: 'percent', better: 'higher',
    minimumSample: 4, comparisonThreshold: 5,
  },
  winnerRate: {
    label: 'Winners per 100 points', shortLabel: 'Winners', unit: 'per100', better: 'higher',
    minimumSample: 12, comparisonThreshold: 1.5,
  },
  unforcedErrorRate: {
    label: 'Unforced errors per 100 points', shortLabel: 'Errors', unit: 'per100', better: 'lower',
    minimumSample: 12, comparisonThreshold: 1.5,
  },
};

export const CHART_METRICS: ProgressMetricKey[] = [
  'pointsWon', 'firstServeWon', 'secondServeWon', 'unforcedErrorRate',
];

interface MetricObservation {
  numerator: number;
  denominator: number;
  value: number | null;
}

export interface PlayerMatchProgress {
  matchId: string;
  date: string;
  matchType: MatchType;
  won: boolean | null;
  recordedPoints: number;
  metrics: Record<ProgressMetricKey, MetricObservation>;
}

export interface ProgressInsight {
  metric: ProgressMetricKey;
  label: string;
  change: number;
  currentValue: number;
  positive: boolean;
  summary: string;
}

export interface DevelopmentArea {
  label: string;
  detail: string;
}

export interface PlayerProgressDashboard {
  snapshots: PlayerMatchProgress[];
  matches: number;
  wins: number;
  losses: number;
  singles: number;
  doubles: number;
  recordedPoints: number;
  recentForm: Array<'W' | 'L'>;
  comparisonMatches: number;
  improvements: ProgressInsight[];
  watchItems: ProgressInsight[];
  strengths: DevelopmentArea[];
  focusAreas: DevelopmentArea[];
}

const metric = (numerator: number, denominator: number): MetricObservation => ({
  numerator,
  denominator,
  value: denominator > 0 ? (numerator / denominator) * 100 : null,
});

function teamWonPoint(point: Point, teamIds: string[]) {
  return teamIds.includes(point.winnerId);
}

function buildMatchSnapshot(playerId: string, match: Match): PlayerMatchProgress {
  const side = getPlayerSide(match.config, playerId);
  const teamIds = getTeamPlayerIds(match.config, side);
  const servicePoints = match.points.filter(point => point.serverPlayerId === playerId);
  const firstServePoints = servicePoints.filter(point => point.serveNumber === 1);
  const secondServePoints = servicePoints.filter(point => point.serveNumber === 2);
  const shortRallies = match.points.filter(point => point.rallyLength <= 4);
  const longRallies = match.points.filter(point => point.rallyLength >= 9);
  const totalPoints = match.points.length;
  const score = getScoreDetails(match.points, match.config);
  const ownSets = side === 'p1' ? score.p1Sets : score.p2Sets;
  const opponentSets = side === 'p1' ? score.p2Sets : score.p1Sets;

  return {
    matchId: match.id,
    date: match.date,
    matchType: match.config.matchType === 'Doubles' ? 'Doubles' : 'Singles',
    won: ownSets === opponentSets ? null : ownSets > opponentSets,
    recordedPoints: totalPoints,
    metrics: {
      pointsWon: metric(match.points.filter(point => teamWonPoint(point, teamIds)).length, totalPoints),
      firstServeWon: metric(firstServePoints.filter(point => teamWonPoint(point, teamIds)).length, firstServePoints.length),
      secondServeWon: metric(secondServePoints.filter(point => teamWonPoint(point, teamIds)).length, secondServePoints.length),
      shortRallyWon: metric(shortRallies.filter(point => teamWonPoint(point, teamIds)).length, shortRallies.length),
      longRallyWon: metric(longRallies.filter(point => teamWonPoint(point, teamIds)).length, longRallies.length),
      winnerRate: metric(match.points.filter(point => point.winnerId === playerId && (point.outcome === 'Winner' || point.outcome === 'Ace')).length, totalPoints),
      unforcedErrorRate: metric(match.points.filter(point => point.loserId === playerId && point.outcome === 'Unforced Error').length, totalPoints),
    },
  };
}

function aggregateMetric(snapshots: PlayerMatchProgress[], key: ProgressMetricKey) {
  const totals = snapshots.reduce((accumulator, snapshot) => ({
    numerator: accumulator.numerator + snapshot.metrics[key].numerator,
    denominator: accumulator.denominator + snapshot.metrics[key].denominator,
  }), { numerator: 0, denominator: 0 });
  return metric(totals.numerator, totals.denominator);
}

function formatValue(value: number, definition: MetricDefinition) {
  return definition.unit === 'percent' ? `${value.toFixed(0)}%` : value.toFixed(1);
}

function comparisonInsights(snapshots: PlayerMatchProgress[]) {
  const groupSize = Math.min(3, Math.floor(snapshots.length / 2));
  if (groupSize < 2) return { groupSize: 0, improvements: [], watchItems: [] };

  const recent = snapshots.slice(-groupSize);
  const previous = snapshots.slice(-(groupSize * 2), -groupSize);
  const insights: ProgressInsight[] = [];

  (Object.keys(PROGRESS_METRICS) as ProgressMetricKey[]).forEach(key => {
    const definition = PROGRESS_METRICS[key];
    const latest = aggregateMetric(recent, key);
    const earlier = aggregateMetric(previous, key);
    if (
      latest.value === null || earlier.value === null ||
      latest.denominator < definition.minimumSample || earlier.denominator < definition.minimumSample
    ) return;

    const rawChange = latest.value - earlier.value;
    if (Math.abs(rawChange) < definition.comparisonThreshold) return;
    const positive = definition.better === 'higher' ? rawChange > 0 : rawChange < 0;
    const direction = rawChange > 0 ? 'up' : 'down';
    const changeLabel = definition.unit === 'percent'
      ? `${Math.abs(rawChange).toFixed(0)} percentage points`
      : `${Math.abs(rawChange).toFixed(1)} per 100 points`;
    insights.push({
      metric: key,
      label: definition.label,
      change: rawChange,
      currentValue: latest.value,
      positive,
      summary: `${direction} ${changeLabel} to ${formatValue(latest.value, definition)}`,
    });
  });

  const ranked = insights.sort((left, right) => {
    const leftDefinition = PROGRESS_METRICS[left.metric];
    const rightDefinition = PROGRESS_METRICS[right.metric];
    const leftImpact = Math.abs(left.change) / leftDefinition.comparisonThreshold;
    const rightImpact = Math.abs(right.change) / rightDefinition.comparisonThreshold;
    return rightImpact - leftImpact;
  });

  return {
    groupSize,
    improvements: ranked.filter(insight => insight.positive).slice(0, 3),
    watchItems: ranked.filter(insight => !insight.positive).slice(0, 3),
  };
}

function developmentAreas(snapshots: PlayerMatchProgress[]) {
  const recent = snapshots.slice(-Math.min(3, snapshots.length));
  if (recent.length < 2) return { strengths: [], focusAreas: [] };

  const values = (Object.keys(PROGRESS_METRICS) as ProgressMetricKey[]).reduce((result, key) => {
    result[key] = aggregateMetric(recent, key);
    return result;
  }, {} as Record<ProgressMetricKey, MetricObservation>);

  const strengths: DevelopmentArea[] = [];
  const focusAreas: DevelopmentArea[] = [];
  const add = (
    target: DevelopmentArea[],
    key: ProgressMetricKey,
    label: string,
    detail: string,
  ) => {
    const observation = values[key];
    const definition = PROGRESS_METRICS[key];
    if (observation.value !== null && observation.denominator >= definition.minimumSample) {
      target.push({ label, detail: `${detail} · ${formatValue(observation.value, definition)}` });
    }
  };

  if ((values.firstServeWon.value ?? 0) >= 60) add(strengths, 'firstServeWon', 'First-serve effectiveness', 'Points won');
  if ((values.secondServeWon.value ?? 0) >= 50) add(strengths, 'secondServeWon', 'Second-serve resilience', 'Points won');
  if ((values.shortRallyWon.value ?? 0) >= 55) add(strengths, 'shortRallyWon', 'Short-rally control', 'Points won');
  if ((values.longRallyWon.value ?? 0) >= 52) add(strengths, 'longRallyWon', 'Long-rally endurance', 'Points won');
  if ((values.unforcedErrorRate.value ?? 100) <= 8) add(strengths, 'unforcedErrorRate', 'Error control', 'Unforced errors per 100 points');

  if ((values.firstServeWon.value ?? 100) < 52) add(focusAreas, 'firstServeWon', 'First-serve effectiveness', 'Points won');
  if ((values.secondServeWon.value ?? 100) < 42) add(focusAreas, 'secondServeWon', 'Second-serve resilience', 'Points won');
  if ((values.shortRallyWon.value ?? 100) < 47) add(focusAreas, 'shortRallyWon', 'Short-rally starts', 'Points won');
  if ((values.longRallyWon.value ?? 100) < 45) add(focusAreas, 'longRallyWon', 'Long-rally endurance', 'Points won');
  if ((values.unforcedErrorRate.value ?? 0) > 12) add(focusAreas, 'unforcedErrorRate', 'Error management', 'Unforced errors per 100 points');

  return { strengths: strengths.slice(0, 3), focusAreas: focusAreas.slice(0, 3) };
}

export function buildPlayerProgress(playerId: string, matches: Match[]): PlayerProgressDashboard {
  const snapshots = matches
    .filter(match => {
      const playerIds = [...getTeamPlayerIds(match.config, 'p1'), ...getTeamPlayerIds(match.config, 'p2')];
      return match.isCompleted && match.points.length > 0 && playerIds.includes(playerId);
    })
    .map(match => buildMatchSnapshot(playerId, match))
    .sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime());

  const resolved = snapshots.filter(snapshot => snapshot.won !== null);
  const comparisons = comparisonInsights(snapshots);
  const areas = developmentAreas(snapshots);

  return {
    snapshots,
    matches: snapshots.length,
    wins: resolved.filter(snapshot => snapshot.won).length,
    losses: resolved.filter(snapshot => !snapshot.won).length,
    singles: snapshots.filter(snapshot => snapshot.matchType === 'Singles').length,
    doubles: snapshots.filter(snapshot => snapshot.matchType === 'Doubles').length,
    recordedPoints: snapshots.reduce((total, snapshot) => total + snapshot.recordedPoints, 0),
    recentForm: resolved.slice(-5).map(snapshot => snapshot.won ? 'W' : 'L'),
    comparisonMatches: comparisons.groupSize,
    improvements: comparisons.improvements,
    watchItems: comparisons.watchItems,
    strengths: areas.strengths,
    focusAreas: areas.focusAreas,
  };
}

export function metricValueForMatch(snapshot: PlayerMatchProgress, key: ProgressMetricKey) {
  return snapshot.metrics[key].value;
}

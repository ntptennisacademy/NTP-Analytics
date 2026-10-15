import type { Point, MatchConfig, Outcome, ShotKind, ShotLocation, ErrorType, ScoreSnapshot, SetScore } from '../types.ts';

export type MatchSide = 'p1' | 'p2';

export function getTeamPlayerIds(config: MatchConfig, side: MatchSide): string[] {
  const ids = side === 'p1'
    ? [config.p1Id, config.p3Id]
    : [config.p2Id, config.p4Id];
  return ids.filter((id): id is string => Boolean(id));
}

export function getPlayerSide(config: MatchConfig, playerId: string): MatchSide {
  return getTeamPlayerIds(config, 'p1').includes(playerId) ? 'p1' : 'p2';
}

export function getServeOrder(config: MatchConfig): string[] {
  const team1 = getTeamPlayerIds(config, 'p1');
  const team2 = getTeamPlayerIds(config, 'p2');
  if (config.matchType !== 'Doubles' || team1.length < 2 || team2.length < 2) {
    return config.initialServerId === config.p2Id
      ? [config.p2Id, config.p1Id]
      : [config.p1Id, config.p2Id];
  }

  const firstTeam = team1.includes(config.initialServerId) ? team1 : team2;
  const secondTeam = firstTeam === team1 ? team2 : team1;
  const firstPartner = firstTeam.find(id => id !== config.initialServerId)!;
  return [config.initialServerId, secondTeam[0], firstPartner, secondTeam[1]];
}

function nextServer(config: MatchConfig, currentServerId: string): string {
  const order = getServeOrder(config);
  const currentIndex = order.indexOf(currentServerId);
  return order[(currentIndex < 0 ? 0 : currentIndex + 1) % order.length];
}

export const POINT_VALUES = ['0', '15', '30', '40', 'Ad'];

export interface CurrentScore {
  p1Points: string;
  p2Points: string;
  p1Games: number;
  p2Games: number;
  p1Sets: number;
  p2Sets: number;
  setHistory: SetScore[];
  servingPlayerId: string;
  isGameOver: boolean;
  isSetOver: boolean;
  isMatchOver: boolean;
  isTieBreak: boolean;
  isSuperTieBreak: boolean;
}

export function scoreFromSnapshot(snapshot: ScoreSnapshot): CurrentScore {
  return {
    ...snapshot,
    setHistory: snapshot.setHistory.map(set => ({ ...set })),
    isGameOver: false,
    isSetOver: false,
    isMatchOver: false,
  };
}

export function getInitialScore(config: MatchConfig): CurrentScore {
  if (config.initialScore) return scoreFromSnapshot(config.initialScore);
  return {
    p1Points: '0', p2Points: '0', p1Games: 0, p2Games: 0, p1Sets: 0, p2Sets: 0,
    setHistory: [], servingPlayerId: config.initialServerId, isGameOver: false,
    isSetOver: false, isMatchOver: false, isTieBreak: false, isSuperTieBreak: false,
  };
}

export function toScoreSnapshot(score: CurrentScore): ScoreSnapshot {
  return {
    p1Points: score.p1Points,
    p2Points: score.p2Points,
    p1Games: score.p1Games,
    p2Games: score.p2Games,
    p1Sets: score.p1Sets,
    p2Sets: score.p2Sets,
    setHistory: score.setHistory.map(set => ({ ...set })),
    servingPlayerId: score.servingPlayerId,
    isTieBreak: score.isTieBreak,
    isSuperTieBreak: score.isSuperTieBreak,
  };
}

export function calculateNewScore(
  current: CurrentScore,
  winnerId: string,
  p1Id: string,
  p2Id: string,
  config: MatchConfig
): CurrentScore {
  let { p1Points, p2Points, p1Games, p2Games, p1Sets, p2Sets, servingPlayerId, setHistory, isTieBreak, isSuperTieBreak } = current;
  const isP1 = getPlayerSide(config, winnerId) === 'p1';
  
  if (isTieBreak) {
    let p1P = parseInt(p1Points) || 0;
    let p2P = parseInt(p2Points) || 0;
    if (isP1) p1P++; else p2P++;
    
    // Target is 10 for super tiebreak, 7 for regular tiebreak
    const target = isSuperTieBreak ? 10 : 7;
    
    if ((p1P >= target || p2P >= target) && Math.abs(p1P - p2P) >= 2) {
      let finalP1Games = p1Games;
      let finalP2Games = p2Games;
      if (isP1) finalP1Games++; else finalP2Games++;
      
      return awardSet({ ...current, p1Points: p1P.toString(), p2Points: p2P.toString(), p1Games: finalP1Games, p2Games: finalP2Games }, isP1 ? 'p1' : 'p2', config, true);
    }
    
    const totalPoints = p1P + p2P;
    if (totalPoints % 2 === 1) {
       servingPlayerId = nextServer(config, servingPlayerId);
    }
    return { ...current, p1Points: p1P.toString(), p2Points: p2P.toString(), servingPlayerId };
  }

  if (config.adScoring) {
    if (isP1) {
      if (p1Points === '40') {
        if (p2Points === 'Ad') p2Points = '40';
        else if (p2Points === '40') p1Points = 'Ad';
        else return awardGame(current, 'p1', config);
      } else if (p1Points === 'Ad') {
        return awardGame(current, 'p1', config);
      } else {
        p1Points = nextPoint(p1Points);
      }
    } else {
      if (p2Points === '40') {
        if (p1Points === 'Ad') p1Points = '40';
        else if (p1Points === '40') p2Points = 'Ad';
        else return awardGame(current, 'p2', config);
      } else if (p2Points === 'Ad') {
        return awardGame(current, 'p2', config);
      } else {
        p2Points = nextPoint(p2Points);
      }
    }
  } else {
    if (isP1) {
      if (p1Points === '40') return awardGame(current, 'p1', config);
      p1Points = nextPoint(p1Points);
    } else {
      if (p2Points === '40') return awardGame(current, 'p2', config);
      p2Points = nextPoint(p2Points);
    }
  }
  return { ...current, p1Points, p2Points };
}

function nextPoint(p: string): string {
  if (p === '0') return '15';
  if (p === '15') return '30';
  if (p === '30') return '40';
  return '0';
}

function awardGame(current: CurrentScore, winnerSide: MatchSide, config: MatchConfig): CurrentScore {
  let { p1Games, p2Games, servingPlayerId } = current;
  if (winnerSide === 'p1') p1Games++; else p2Games++;
  
  const p1Points = '0';
  const p2Points = '0';
  const nextServingPlayerId = nextServer(config, servingPlayerId);
  const gamesNeeded = config.gamesPerSet;

  const updatedWithGame: CurrentScore = {
    ...current,
    p1Points,
    p2Points,
    p1Games,
    p2Games,
    servingPlayerId: nextServingPlayerId
  };

  if (config.tieBreak && p1Games === gamesNeeded && p2Games === gamesNeeded) {
    return { ...updatedWithGame, isTieBreak: true };
  }

  if (p1Games >= gamesNeeded && (Math.abs(p1Games - p2Games) >= 2 || (!config.tieBreak && p1Games > gamesNeeded))) {
    return awardSet(updatedWithGame, 'p1', config, false);
  } else if (p2Games >= gamesNeeded && (Math.abs(p2Games - p1Games) >= 2 || (!config.tieBreak && p2Games > gamesNeeded))) {
    return awardSet(updatedWithGame, 'p2', config, false);
  }

  return updatedWithGame;
}

function awardSet(current: CurrentScore, winnerSide: MatchSide, config: MatchConfig, viaTieBreak: boolean): CurrentScore {
  let { p1Games, p2Games, p1Sets, p2Sets, setHistory, servingPlayerId } = current;
  if (winnerSide === 'p1') p1Sets++; else p2Sets++;
  const newHistory = [...setHistory, { p1: p1Games, p2: p2Games }];
  
  const setsToWinCount = typeof config.setsToWin === 'number' ? Math.ceil(config.setsToWin / 2) : 1;
  const isMatchOver = p1Sets >= setsToWinCount || p2Sets >= setsToWinCount;

  // Handle transitions to super tiebreak for deciding set
  const setsPlayed = p1Sets + p2Sets;
  const isEnteringDecidingSet = !isMatchOver && setsPlayed === (typeof config.setsToWin === 'number' ? config.setsToWin - 1 : 0);
  const isSuperTieBreakNext = isEnteringDecidingSet && config.decidingSetFormat === 'Super Tiebreak';

  return { 
    ...current, 
    p1Points: '0', 
    p2Points: '0', 
    p1Games: 0, 
    p2Games: 0, 
    p1Sets, 
    p2Sets, 
    setHistory: newHistory, 
    servingPlayerId,
    isMatchOver, 
    isSetOver: true,
    isTieBreak: isSuperTieBreakNext, 
    isSuperTieBreak: isSuperTieBreakNext
  };
}

export function getScoreDetails(points: Point[], config: MatchConfig): CurrentScore {
  let current = getInitialScore(config);
  const adjustments = [...(config.scoreAdjustments || [])]
    .filter(adjustment => adjustment.afterPoint >= 0 && adjustment.afterPoint <= points.length)
    .sort((a, b) => a.afterPoint - b.afterPoint);
  let adjustmentIndex = 0;

  for (let pointIndex = 0; pointIndex <= points.length; pointIndex += 1) {
    while (adjustmentIndex < adjustments.length && adjustments[adjustmentIndex].afterPoint === pointIndex) {
      current = scoreFromSnapshot(adjustments[adjustmentIndex].score);
      adjustmentIndex += 1;
    }
    if (pointIndex < points.length) {
      const point = points[pointIndex];
      current = calculateNewScore(current, point.winnerId, config.p1Id, config.p2Id, config);
    }
  }
  return current;
}

export function getFinalScoreString(points: Point[], config: MatchConfig): string {
  const current = getScoreDetails(points, config);
  const isSingleSet = config.setsToWin === 1 || config.setsToWin === 'Pro Set' || config.setsToWin === 'Fast4';

  if (isSingleSet) {
    if (current.setHistory.length > 0) {
       return `${current.setHistory[0].p1}-${current.setHistory[0].p2}`;
    }
    return `${current.p1Games}-${current.p2Games}`;
  }
  
  const setsString = current.setHistory.map(s => `${s.p1}-${s.p2}`).join(', ');
  const currentGames = (!current.isMatchOver && (current.p1Games > 0 || current.p2Games > 0)) ? `${current.p1Games}-${current.p2Games}` : '';
  
  let result = `${current.p1Sets}-${current.p2Sets}`;
  if (setsString || currentGames) {
    result += ` (${setsString}${setsString && currentGames ? ', ' : ''}${currentGames})`;
  }
  return result;
}

export interface DetailedStat {
  won: number;
  total: number;
  pct: number;
}

export interface ShotStatRow {
  label: string;
  p1: number;
  p2: number;
}

export function calculateStats(points: Point[], p1Players: string | string[], p2Players: string | string[]) {
  const p1Ids = Array.isArray(p1Players) ? p1Players : [p1Players];
  const p2Ids = Array.isArray(p2Players) ? p2Players : [p2Players];

  const getStats = (playerIds: string[], opponentIds: string[]) => {
    const servicePoints = points.filter(p => playerIds.includes(p.serverPlayerId));
    const returnPoints = points.filter(p => opponentIds.includes(p.serverPlayerId));
    const wonByTeam = (point: Point) => playerIds.includes(point.winnerId);
    
    const firstServesInCount = servicePoints.filter(p => p.serveNumber === 1 && p.outcome !== 'Double Fault').length;
    const firstServesTotalCount = servicePoints.length; 
    const secondServesInCount = servicePoints.filter(p => p.serveNumber === 2 && p.outcome !== 'Double Fault').length;
    const secondServesTotalCount = servicePoints.filter(p => p.serveNumber === 2).length;

    const createDetailed = (won: number, total: number): DetailedStat => ({
      won,
      total,
      pct: total > 0 ? (won / total) * 100 : 0
    });

    const firstServePointsWonCount = servicePoints.filter(p => p.serveNumber === 1 && wonByTeam(p)).length;
    const firstServePointsTotalCount = servicePoints.filter(p => p.serveNumber === 1).length;
    const secondServePointsWonCount = servicePoints.filter(p => p.serveNumber === 2 && wonByTeam(p)).length;
    const secondServePointsTotalCount = servicePoints.filter(p => p.serveNumber === 2).length;

    const isBP = (p: Point, serverId: string) => {
      const s = p.scoreAtStart;
      const isP1Serving = p1Ids.includes(serverId);
      if (isP1Serving) {
        return (s.p2Points === '40' && s.p1Points !== '40' && s.p1Points !== 'Ad') || (s.p2Points === 'Ad');
      } else {
        return (s.p1Points === '40' && s.p2Points !== '40' && s.p2Points !== 'Ad') || (s.p1Points === 'Ad');
      }
    };

    const opponentBPOpps = servicePoints.filter(p => isBP(p, p.serverPlayerId));
    const breakPointsSavedCount = opponentBPOpps.filter(wonByTeam).length;
    const firstReturnPointsWonCount = returnPoints.filter(p => p.serveNumber === 1 && wonByTeam(p)).length;
    const firstReturnPointsTotalCount = returnPoints.filter(p => p.serveNumber === 1).length;
    const secondReturnPointsWonCount = returnPoints.filter(p => p.serveNumber === 2 && wonByTeam(p)).length;
    const secondReturnPointsTotalCount = returnPoints.filter(p => p.serveNumber === 2).length;
    const myBPOpps = returnPoints.filter(p => isBP(p, p.serverPlayerId));
    const breakPointsWonCount = myBPOpps.filter(wonByTeam).length;

    return {
      firstServePercentage: createDetailed(firstServesInCount, firstServesTotalCount),
      secondServePercentage: createDetailed(secondServesInCount, secondServesTotalCount),
      aces: points.filter(p => playerIds.includes(p.winnerId) && p.outcome === 'Ace').length,
      doubleFaults: points.filter(p => playerIds.includes(p.loserId) && p.outcome === 'Double Fault').length,
      winners: points.filter(p => playerIds.includes(p.winnerId) && p.outcome === 'Winner').length,
      unforcedErrors: points.filter(p => playerIds.includes(p.loserId) && p.outcome === 'Unforced Error').length,
      forcedErrors: points.filter(p => playerIds.includes(p.loserId) && p.outcome === 'Forced Error').length,
      firstServePointsWon: createDetailed(firstServePointsWonCount, firstServePointsTotalCount),
      secondServePointsWon: createDetailed(secondServePointsWonCount, secondServePointsTotalCount),
      breakPointsSaved: createDetailed(breakPointsSavedCount, opponentBPOpps.length),
      firstReturnPointsWon: createDetailed(firstReturnPointsWonCount, firstReturnPointsTotalCount),
      secondReturnPointsWon: createDetailed(secondReturnPointsWonCount, secondReturnPointsTotalCount),
      breakPointsWon: createDetailed(breakPointsWonCount, myBPOpps.length),
      totalPointsWon: points.filter(wonByTeam).length,
      pointsWonPct: points.length > 0 ? (points.filter(wonByTeam).length / points.length) * 100 : 0,
      touches04: createDetailed(
        points.filter(p => wonByTeam(p) && p.rallyLength <= 4).length,
        points.filter(p => p.rallyLength <= 4).length
      ),
      touches58: createDetailed(
        points.filter(p => wonByTeam(p) && p.rallyLength >= 5 && p.rallyLength <= 8).length,
        points.filter(p => p.rallyLength >= 5 && p.rallyLength <= 8).length
      ),
      touches9plus: createDetailed(
        points.filter(p => wonByTeam(p) && p.rallyLength >= 9).length,
        points.filter(p => p.rallyLength >= 9).length
      )
    };
  };

  return {
    p1: getStats(p1Ids, p2Ids),
    p2: getStats(p2Ids, p1Ids)
  };
}

export function calculateShotBreakdown(points: Point[], p1Players: string | string[], p2Players: string | string[], outcomeType: Outcome): ShotStatRow[] {
  const p1Ids = Array.isArray(p1Players) ? p1Players : [p1Players];
  const p2Ids = Array.isArray(p2Players) ? p2Players : [p2Players];
  const rows: ShotStatRow[] = [];
  const relevantPoints = points.filter(p => p.outcome === outcomeType);
  const shotKeys = [
    { label: 'Forehand', side: 'Forehand', kind: 'Regular' },
    { label: 'Forehand Volley', side: 'Forehand', kind: 'Volley' },
    { label: 'Forehand Slice', side: 'Forehand', kind: 'Slice' },
    { label: 'Forehand Return', side: 'Forehand', kind: 'Return' },
    { label: 'Inside-In', side: 'Forehand', kind: 'Inside-In' },
    { label: 'Inside-Out', side: 'Forehand', kind: 'Inside-Out' },
    { label: 'Backhand', side: 'Backhand', kind: 'Regular' },
    { label: 'Backhand Slice', side: 'Backhand', kind: 'Slice' },
    { label: 'Backhand Return', side: 'Backhand', kind: 'Return' },
    { label: 'Backhand Volley', side: 'Backhand', kind: 'Volley' },
    { label: 'Approach', side: '', kind: 'Approach' },
    { label: 'Drop Shot', side: '', kind: 'Drop Shot' },
  ];

  shotKeys.forEach(k => {
    const p1Count = relevantPoints.filter(p => {
      const isRelevant = (outcomeType === 'Winner' || outcomeType === 'Ace') ? p1Ids.includes(p.winnerId) : p1Ids.includes(p.loserId);
      if (!isRelevant) return false;
      const sideMatch = !k.side || p.shotSide === k.side;
      const kindMatch = !k.kind || p.shotKind === k.kind || (k.kind === 'Regular' && !p.shotKind);
      return sideMatch && kindMatch;
    }).length;

    const p2Count = relevantPoints.filter(p => {
      const isRelevant = (outcomeType === 'Winner' || outcomeType === 'Ace') ? p2Ids.includes(p.winnerId) : p2Ids.includes(p.loserId);
      if (!isRelevant) return false;
      const sideMatch = !k.side || p.shotSide === k.side;
      const kindMatch = !k.kind || p.shotKind === k.kind || (k.kind === 'Regular' && !p.shotKind);
      return sideMatch && kindMatch;
    }).length;

    if (p1Count > 0 || p2Count > 0) {
      rows.push({ label: k.label, p1: p1Count, p2: p2Count });
    }
  });

  const totalP1 = relevantPoints.filter(p => (outcomeType === 'Winner' || outcomeType === 'Ace') ? p1Ids.includes(p.winnerId) : p1Ids.includes(p.loserId)).length;
  const totalP2 = relevantPoints.filter(p => (outcomeType === 'Winner' || outcomeType === 'Ace') ? p2Ids.includes(p.winnerId) : p2Ids.includes(p.loserId)).length;
  rows.push({ label: 'Total', p1: totalP1, p2: totalP2 });
  return rows;
}

export function calculateServePlacementStats(points: Point[], playerId: string, scoringTeamIds: string[] = [playerId]) {
  const servicePoints = points.filter(p => p.serverPlayerId === playerId && p.servePlacement);
  
  const stats: any = {
    Deuce: { T: { total: 0, won: 0, aces: 0 }, Body: { total: 0, won: 0, aces: 0 }, Wide: { total: 0, won: 0, aces: 0 } },
    Ad: { T: { total: 0, won: 0, aces: 0 }, Body: { total: 0, won: 0, aces: 0 }, Wide: { total: 0, won: 0, aces: 0 } }
  };

  servicePoints.forEach(p => {
    const court = p.courtSide || 'Deuce';
    const placement = p.servePlacement!;
    if (!stats[court]) stats[court] = { T: { total: 0, won: 0, aces: 0 }, Body: { total: 0, won: 0, aces: 0 }, Wide: { total: 0, won: 0, aces: 0 } };
    
    stats[court][placement].total++;
    if (scoringTeamIds.includes(p.winnerId)) {
      stats[court][placement].won++;
    }
    if (p.winnerId === playerId && p.outcome === 'Ace') {
      stats[court][placement].aces++;
    }
  });

  return stats;
}

export function getCourtSide(p: Point): 'Deuce' | 'Ad' {
  const s = p.scoreAtStart;
  const getNum = (pts: string) => {
    if (pts === '0') return 0;
    if (pts === '15') return 1;
    if (pts === '30') return 2;
    if (pts === '40') return 3;
    if (pts === 'Ad') return 4;
    return parseInt(pts) || 0;
  };
  const total = getNum(s.p1Points) + getNum(s.p2Points);
  return total % 2 === 0 ? 'Deuce' : 'Ad';
}

export function calculateServeTypeStats(points: Point[], playerId: string, scoringTeamIds: string[] = [playerId]) {
  const servicePoints = points.filter(p => p.serverPlayerId === playerId && p.serveType);
  const types: ('Flat' | 'Slice' | 'Kick')[] = ['Flat', 'Slice', 'Kick'];
  
  const stats: any = {};
  types.forEach(t => {
    const pts = servicePoints.filter(p => p.serveType === t);
    stats[t] = {
      total: pts.length,
      won: pts.filter(p => scoringTeamIds.includes(p.winnerId)).length,
      aces: pts.filter(p => p.outcome === 'Ace').length
    };
  });
  return stats;
}

export function calculateDetailedShotStats(points: Point[], playerId: string) {
  const playerPoints = points.filter(p => (p.winnerId === playerId || p.loserId === playerId));
  
  const placementStats: Record<ShotLocation, { winners: number; total: number }> = {
    'Cross Court': { winners: 0, total: 0 },
    'Middle': { winners: 0, total: 0 },
    'Down the Line': { winners: 0, total: 0 }
  };

  const errorStats: Record<ErrorType, number> = {
    'Net': 0,
    'Long': 0,
    'Wide': 0
  };

  points.forEach(p => {
    // Placement tracking
    if (p.location) {
      const isWinnerShot = (p.outcome === 'Winner' || p.outcome === 'Ace');
      const isErrorShot = (p.outcome === 'Unforced Error' || p.outcome === 'Forced Error');
      const shotOwnerId = isWinnerShot ? p.winnerId : (isErrorShot ? p.loserId : null);

      if (shotOwnerId === playerId) {
        placementStats[p.location].total++;
        if (isWinnerShot) {
          placementStats[p.location].winners++;
        }
      }
    }

    // Error tracking
    if (p.loserId === playerId && p.errorType) {
      errorStats[p.errorType]++;
    }
  });

  return { placementStats, errorStats };
}

export function getPointDescription(p: Point, players: {id: string, name: string}[]): string {
  const winner = players.find(pl => pl.id === p.winnerId)?.name;
  const loser = players.find(pl => pl.id === p.loserId)?.name;

  if (p.outcome === 'Winner' || p.outcome === 'Ace') {
    if (p.shotSide || p.shotKind) {
        return `${winner} won the point with a ${p.location?.toLowerCase() || ''} ${p.shotSide?.toLowerCase() || ''} ${p.shotKind?.toLowerCase() || ''} winner`.replace(/\s+/g, ' ').trim();
    }
    return `${winner} won the point`;
  } else if (p.outcome === 'Double Fault') {
    return `${loser} lost the point with a ${p.errorType?.toLowerCase() || ''} double fault`.replace(/\s+/g, ' ').trim();
  } else {
    const outcomeLabel = p.outcome === 'Unforced Error' ? 'unforced error' : 'forced error';
    const detail = `${p.errorType || ''} ${p.location || ''} ${p.shotSide || ''} ${outcomeLabel}`.toLowerCase().replace(/\s+/g, ' ').trim();
    return `${loser} lost the point with a ${detail}`;
  }
}

// Fix redundant and potentially incorrect literal type comparisons
export function isWinningPointOfGame(p: Point, config: MatchConfig): boolean {
  const s = p.scoreAtStart;
  const winnerId = p.winnerId;
  const isP1 = getPlayerSide(config, winnerId) === 'p1';
  if (config.adScoring) {
    if (isP1) {
      // P1 wins game if: (Has 40 AND P2 does not have 40 or Ad) OR (P1 has Ad)
      return (s.p1Points === '40' && s.p2Points !== '40' && s.p2Points !== 'Ad') || (s.p1Points === 'Ad');
    } else {
      // P2 wins game if: (Has 40 AND P1 does not have 40 or Ad) OR (P2 has Ad)
      return (s.p2Points === '40' && s.p1Points !== '40' && s.p1Points !== 'Ad') || (s.p2Points === 'Ad');
    }
  } else {
    return isP1 ? s.p1Points === '40' : s.p2Points === '40';
  }
}

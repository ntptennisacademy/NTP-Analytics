import { calculateStats, getFinalScoreString, getScoreDetails } from '../logic/tennisLogic.ts';
import type { MatchConfig, Point, ScoreSnapshot } from '../types.ts';

const startAtThreeLove: ScoreSnapshot = {
  p1Points: '30',
  p2Points: '15',
  p1Games: 3,
  p2Games: 0,
  p1Sets: 0,
  p2Sets: 0,
  setHistory: [],
  servingPlayerId: 'b',
  isTieBreak: false,
  isSuperTieBreak: false,
};

const config: MatchConfig = {
  matchType: 'Singles',
  p1Id: 'a',
  p2Id: 'b',
  initialServerId: 'b',
  scoringType: 'Simple',
  adScoring: true,
  tieBreak: true,
  setsToWin: 1,
  gamesPerSet: 6,
  decidingSetFormat: 'Full Set',
  courtSurface: 'Hard',
  courtSpeed: 'Neutral',
  courtType: 'Outdoor',
  description: '',
  city: '',
  state: '',
  temperature: '',
  humidity: '',
  initialScore: startAtThreeLove,
};

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const firstPoint: Point = {
  winnerId: 'a',
  loserId: 'b',
  outcome: 'Winner',
  serverPlayerId: 'b',
  serveNumber: 1,
  rallyLength: 3,
  scoreAtStart: {
    p1Points: '30', p2Points: '15', p1Games: 3, p2Games: 0, p1Sets: 0, p2Sets: 0,
  },
};

let score = getScoreDetails([], config);
assert(score.p1Games === 3 && score.p2Games === 0, 'A match can begin from a 3-0 game score.');
assert(score.p1Points === '30' && score.p2Points === '15', 'Starting point scores must be preserved.');
assert(score.servingPlayerId === 'b', 'The coach-selected current server must be used.');

score = getScoreDetails([firstPoint], config);
assert(score.p1Points === '40' && score.p1Games === 3, 'New points must continue from the entered score.');

const correctedConfig: MatchConfig = {
  ...config,
  scoreAdjustments: [{
    afterPoint: 1,
    score: {
      ...startAtThreeLove,
      p1Points: '0',
      p2Points: '0',
      p2Games: 1,
      servingPlayerId: 'a',
    },
  }],
};

score = getScoreDetails([firstPoint], correctedConfig);
assert(score.p1Games === 3 && score.p2Games === 1, 'A correction must replace the live score at its checkpoint.');
assert(score.servingPlayerId === 'a', 'A correction must replace the current server.');
assert(getFinalScoreString([firstPoint], correctedConfig) === '3-1', 'The match list must show the corrected score.');

const stats = calculateStats([firstPoint], 'a', 'b');
assert(stats.p1.totalPointsWon === 1, 'Entered historical scores must not create fake statistical points.');

console.log('Mid-match score and server correction checks passed.');

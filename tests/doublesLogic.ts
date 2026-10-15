import { calculateNewScore, getPlayerSide, getServeOrder, type CurrentScore } from '../logic/tennisLogic.ts';
import type { MatchConfig } from '../types.ts';

const config: MatchConfig = {
  matchType: 'Doubles',
  p1Id: 'a',
  p2Id: 'c',
  p3Id: 'b',
  p4Id: 'd',
  initialServerId: 'a',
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
};

const freshScore = (): CurrentScore => ({
  p1Points: '0',
  p2Points: '0',
  p1Games: 0,
  p2Games: 0,
  p1Sets: 0,
  p2Sets: 0,
  setHistory: [],
  servingPlayerId: config.initialServerId,
  isGameOver: false,
  isSetOver: false,
  isMatchOver: false,
  isTieBreak: false,
  isSuperTieBreak: false,
});

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

assert(getPlayerSide(config, 'b') === 'p1', 'Team 1 partner must score for Team 1.');
assert(getPlayerSide(config, 'd') === 'p2', 'Team 2 partner must score for Team 2.');
assert(getServeOrder(config).join(',') === 'a,c,b,d', 'Doubles serve order must alternate teams and partners.');

let score = freshScore();
for (let point = 0; point < 4; point += 1) {
  score = calculateNewScore(score, 'b', config.p1Id, config.p2Id, config);
}
assert(score.p1Games === 1 && score.p2Games === 0, 'A partner winning four points must award the game to Team 1.');
assert(score.servingPlayerId === 'c', 'The next server must come from Team 2.');

for (let point = 0; point < 4; point += 1) {
  score = calculateNewScore(score, 'd', config.p1Id, config.p2Id, config);
}
assert(score.p1Games === 1 && score.p2Games === 1, 'Team 2 partner points must award Team 2 a game.');
assert(score.servingPlayerId === 'b', 'The third server must be the first Team 1 server\'s partner.');

const legacySinglesConfig: MatchConfig = {
  ...config,
  matchType: undefined,
  p3Id: undefined,
  p4Id: undefined,
};
assert(getServeOrder(legacySinglesConfig).join(',') === 'a,c', 'Existing singles records must keep their two-player serve order.');

console.log('Doubles scoring and serve rotation checks passed.');

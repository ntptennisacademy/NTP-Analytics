import React from 'react';
import { Player, MatchConfig, CourtSurface, CourtSpeed, CourtType, ScoringType, DecidingSetFormat, ScoreSnapshot } from '../types';
import { Header, SegmentedControl, Card, SectionLabel } from '../components/UI';
import ScoreEditor, { isValidScoreSnapshot } from '../components/ScoreEditor';

interface SetupViewProps {
  players: Player[];
  onStartMatch: (config: MatchConfig) => void;
  onCancel: () => void;
  onAddNewPlayer: () => void;
  initialConfig?: MatchConfig;
  initialMatchType?: 'Singles' | 'Doubles';
  onMatchTypeChange?: (matchType: 'Singles' | 'Doubles') => void;
  membershipActive?: boolean;
  onUpgrade?: () => void;
}

const SetupView: React.FC<SetupViewProps> = ({ players, onStartMatch, onCancel, onAddNewPlayer, initialConfig, initialMatchType = 'Singles', onMatchTypeChange, membershipActive = false, onUpgrade }) => {
  const [matchType, setMatchType] = React.useState<'Singles' | 'Doubles'>(initialConfig?.matchType || initialMatchType);
  const [p1Id, setP1Id] = React.useState(initialConfig?.p1Id || '');
  const [p2Id, setP2Id] = React.useState(initialConfig?.p2Id || '');
  const [p3Id, setP3Id] = React.useState(initialConfig?.p3Id || '');
  const [p4Id, setP4Id] = React.useState(initialConfig?.p4Id || '');
  const [serverId, setServerId] = React.useState(initialConfig?.initialServerId || '');
  const [scoringType, setScoringType] = React.useState<ScoringType>(initialConfig?.scoringType || 'Shot Stats');
  const [adScoring, setAdScoring] = React.useState(initialConfig ? initialConfig.adScoring : true);
  const [tieBreak, setTieBreak] = React.useState(initialConfig ? initialConfig.tieBreak : true);
  const [numSets, setNumSets] = React.useState<any>(initialConfig?.setsToWin || 1);
  const [gamesPerSet, setGamesPerSet] = React.useState(initialConfig?.gamesPerSet || 6);
  const [decidingSetFormat, setDecidingSetFormat] = React.useState<DecidingSetFormat>(initialConfig?.decidingSetFormat || 'Full Set');
  const [surface, setSurface] = React.useState<CourtSurface>(initialConfig?.courtSurface || 'Hard');
  const [speed, setSpeed] = React.useState<CourtSpeed>(initialConfig?.courtSpeed || 'Neutral');
  const [type, setType] = React.useState<CourtType>(initialConfig?.courtType || 'Outdoor');

  const [description, setDescription] = React.useState(initialConfig?.description || '');
  const [city, setCity] = React.useState(initialConfig?.city || '');
  const [state, setState] = React.useState(initialConfig?.state || '');
  const [temp, setTemp] = React.useState(initialConfig?.temperature || '');
  const [humidity, setHumidity] = React.useState(initialConfig?.humidity || '');
  const [round, setRound] = React.useState(initialConfig?.round || '');

  const [trackServe, setTrackServe] = React.useState(initialConfig?.trackServe ?? true);
  const [trackShotPlacement, setTrackShotPlacement] = React.useState(initialConfig?.trackShotPlacement ?? true);
  const [trackErrorType, setTrackErrorType] = React.useState(initialConfig?.trackErrorType ?? true);

  const [startMidMatch, setStartMidMatch] = React.useState(Boolean(initialConfig?.initialScore));
  const [startingScore, setStartingScore] = React.useState<ScoreSnapshot>(() => initialConfig?.initialScore || {
    p1Points: '0',
    p2Points: '0',
    p1Games: 0,
    p2Games: 0,
    p1Sets: 0,
    p2Sets: 0,
    setHistory: [],
    servingPlayerId: initialConfig?.initialServerId || '',
    isTieBreak: false,
    isSuperTieBreak: false,
  });

  const selectedPlayerIds = matchType === 'Doubles' ? [p1Id, p2Id, p3Id, p4Id] : [p1Id, p2Id];
  const hasUniquePlayers = selectedPlayerIds.filter(Boolean).length === new Set(selectedPlayerIds.filter(Boolean)).size;
  const scoreValidationConfig: MatchConfig = {
    matchType, p1Id, p2Id, p3Id, p4Id, initialServerId: serverId,
    scoringType, adScoring, tieBreak, setsToWin: numSets, gamesPerSet,
    decidingSetFormat, courtSurface: surface, courtSpeed: speed, courtType: type,
    description, city, state, temperature: temp, humidity, round,
  };
  const startingScoreValid = !startMidMatch || isValidScoreSnapshot({ ...startingScore, servingPlayerId: serverId }, scoreValidationConfig);
  const canStart = Boolean(p1Id && p2Id && serverId && selectedPlayerIds.includes(serverId) && hasUniquePlayers && startingScoreValid && (matchType === 'Singles' || (p3Id && p4Id)));

  const chooseServer = (id: string) => {
    setServerId(id);
    setStartingScore(current => ({ ...current, servingPlayerId: id }));
  };

  const handleStart = () => {
    if (!canStart) return;
    const p1 = players.find(p => p.id === p1Id);
    const p2 = players.find(p => p.id === p2Id);
    const p3 = players.find(p => p.id === p3Id);
    const p4 = players.find(p => p.id === p4Id);

    onStartMatch({
      matchType,
      p1Id,
      p2Id,
      p3Id: matchType === 'Doubles' ? p3Id : undefined,
      p4Id: matchType === 'Doubles' ? p4Id : undefined,
      p1Name: p1?.name || initialConfig?.p1Name,
      p2Name: p2?.name || initialConfig?.p2Name,
      p3Name: matchType === 'Doubles' ? (p3?.name || initialConfig?.p3Name) : undefined,
      p4Name: matchType === 'Doubles' ? (p4?.name || initialConfig?.p4Name) : undefined,
      initialServerId: serverId,
      scoringType,
      adScoring,
      tieBreak,
      setsToWin: numSets,
      gamesPerSet,
      decidingSetFormat,
      courtSurface: surface,
      courtSpeed: speed,
      courtType: type,
      description,
      city,
      state,
      temperature: temp,
      humidity,
      round,
      existingMatchId: initialConfig?.existingMatchId,
      trackServe,
      trackShotPlacement,
      trackErrorType,
      initialScore: startMidMatch ? { ...startingScore, servingPlayerId: serverId } : undefined,
      scoreAdjustments: initialConfig?.scoreAdjustments,
    });
  };

  const playerName = (id: string, fallback?: string) => players.find(player => player.id === id)?.name || fallback || '';
  const fallbackPlayerName = (id: string) => {
    if (id === initialConfig?.p1Id) return initialConfig.p1Name;
    if (id === initialConfig?.p2Id) return initialConfig.p2Name;
    if (id === initialConfig?.p3Id) return initialConfig.p3Name;
    if (id === initialConfig?.p4Id) return initialConfig.p4Name;
    return undefined;
  };
  const playerSelect = (
    value: string,
    onChange: (value: string) => void,
    label: string,
    fallbackName?: string,
  ) => (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      className="w-full bg-iosBg py-3 px-3 rounded-xl text-[16px] font-medium border-none"
    >
      <option value="">{label}</option>
      {players.map(player => (
        <option
          key={player.id}
          value={player.id}
          disabled={selectedPlayerIds.some(id => id === player.id && id !== value)}
        >
          {player.name}
        </option>
      ))}
      {value && !players.some(player => player.id === value) && fallbackName && (
        <option value={value}>{fallbackName} (Unsaved)</option>
      )}
    </select>
  );

  const showDecidingSetOption = numSets === 3 || numSets === 5;

  return (
    <div className="form-screen min-h-[100dvh] bg-iosBg pb-20">
      <header className="action-bar glass-header sticky top-0 z-50">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4">
          <button type="button" onClick={onCancel} className="flex min-w-0 items-center gap-1 text-base font-semibold text-primary sm:text-lg">
            <i className="fa-solid fa-chevron-left shrink-0 text-sm"></i>
            <span className="truncate">{initialConfig ? 'Edit Match' : 'Matches'}</span>
          </button>
          <button
            type="button"
            onClick={handleStart}
            disabled={!canStart}
            className="form-submit"
          >
            {initialConfig ? 'Save Changes' : 'Start Match'}
          </button>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pt-2 sm:px-6">
        <section>
          <h1 className="mb-4 text-3xl tracking-tight font-bold">{initialConfig ? 'Match settings' : 'New match'}</h1>
          <Card className="p-4">
            <SegmentedControl ariaLabel="Match type"
              options={[{ label: 'Singles', value: 'Singles' }, { label: 'Doubles', value: 'Doubles' }]}
              value={matchType}
              onChange={(v: any) => {
                setMatchType(v);
                onMatchTypeChange?.(v);
                if (v === 'Singles' && serverId !== p1Id && serverId !== p2Id) chooseServer('');
              }}
            />
          </Card>
        </section>

        <section className="mt-6">
          <SectionLabel>Players</SectionLabel>
          <Card>
            <button
              type="button"
              onClick={onAddNewPlayer}
              className="w-full text-left px-4 py-4 text-primary font-bold text-[16px] border-b border-iosDivider/50"
            >
              <i className="fa-solid fa-plus mr-2" aria-hidden="true"/>Add player
            </button>
            <div className="p-4 space-y-4">
              {matchType === 'Singles' ? (
                <>
                  {playerSelect(p1Id, setP1Id, 'Player One', initialConfig?.p1Name)}
                  {playerSelect(p2Id, setP2Id, 'Player Two', initialConfig?.p2Name)}
                  <div className="flex bg-[#E9E9EB] p-1 rounded-lg">
                    {[p1Id, p2Id].map((id, index) => (
                      <button
                        type="button"
                        key={id || index}
                        aria-pressed={Boolean(id && serverId === id)} disabled={!id} onClick={() => id && chooseServer(id)}
                        className={`flex-1 min-w-0 min-h-11 py-2 px-2 text-sm font-semibold rounded-md transition-all ${serverId === id && id ? 'bg-white shadow-sm text-black' : 'text-black/60'}`}
                      >
                        <span className="block truncate">{id ? `${playerName(id, fallbackPlayerName(id))} Serving` : `Player ${index + 1} Serving`}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-primary/10 bg-primary/[0.03] p-3 space-y-3">
                    <p className="text-xs font-semibold tracking-normal text-primary">Team 1</p>
                    {playerSelect(p1Id, setP1Id, 'Team 1, Player 1', initialConfig?.p1Name)}
                    {playerSelect(p3Id, setP3Id, 'Team 1, Player 2', initialConfig?.p3Name)}
                  </div>
                  <div className="rounded-xl border border-iosDivider/40 bg-[#F7F7F9] p-3 space-y-3">
                    <p className="text-xs font-semibold tracking-normal text-iosGray">Team 2</p>
                    {playerSelect(p2Id, setP2Id, 'Team 2, Player 1', initialConfig?.p2Name)}
                    {playerSelect(p4Id, setP4Id, 'Team 2, Player 2', initialConfig?.p4Name)}
                  </div>
                <p className="px-1 text-[11px] font-medium leading-4 text-iosGray">
                  Players rotate serves in the order shown within each team, starting with your selected first server.
                </p>
                  <div>
                    <p className="mb-2 text-xs font-semibold tracking-normal text-iosGray">First Server</p>
                    {!selectedPlayerIds.some(Boolean) ? (
                      <p className="text-sm text-iosGray">Select players above to choose who serves first.</p>
                    ) : <div className="grid grid-cols-2 gap-1 bg-[#E9E9EB] p-1 rounded-lg">
                      {selectedPlayerIds.filter(Boolean).map((id, index) => (
                        <button
                          type="button"
                          key={id}
                          aria-pressed={serverId === id} onClick={() => chooseServer(id)}
                          className={`min-w-0 min-h-11 py-2 px-2 text-sm font-semibold rounded-md transition-all ${serverId === id ? 'bg-white shadow-sm text-black' : 'text-black/60'}`}
                        >
                          <span className="block truncate">{playerName(id, fallbackPlayerName(id)) || `Player ${index + 1}`}</span>
                        </button>
                      ))}
                    </div>}
                  </div>
                </>
              )}
              {!hasUniquePlayers && <p role="alert" className="text-sm font-semibold text-red-600">Each position must use a different player.</p>}
            </div>
          </Card>
        </section>

        <section className="mt-6">
          <SectionLabel>Starting score</SectionLabel>
          <Card className="p-4 space-y-4">
            <SegmentedControl ariaLabel="Starting score"
              options={[
                { label: 'Start at 0-0', value: 'fresh' },
                { label: 'Join Mid-Match', value: 'mid-match' },
              ]}
              value={startMidMatch ? 'mid-match' : 'fresh'}
              onChange={value => setStartMidMatch(value === 'mid-match')}
            />
            {startMidMatch && (
              <>
                <p className="text-xs leading-5 text-iosGray">
                  Enter the score you can see now. Earlier points will not be added to player statistics.
                </p>
                <ScoreEditor
                  config={scoreValidationConfig}
                  score={{ ...startingScore, servingPlayerId: serverId }}
                  participants={selectedPlayerIds.filter(Boolean).map(id => ({
                    id,
                    name: playerName(id, fallbackPlayerName(id)) || 'Player',
                  }))}
                  sideOneLabel={matchType === 'Doubles'
                    ? 'Team 1'
                    : (playerName(p1Id, initialConfig?.p1Name) || 'Player 1')}
                  sideTwoLabel={matchType === 'Doubles'
                    ? 'Team 2'
                    : (playerName(p2Id, initialConfig?.p2Name) || 'Player 2')}
                  onChange={next => {
                    setStartingScore(next);
                    setServerId(next.servingPlayerId);
                  }}
                />
              </>
            )}
          </Card>
        </section>

        <section className="mt-6">
          <SectionLabel>Number of sets</SectionLabel>
          <Card className="p-4">
            <SegmentedControl
              className="set-count" ariaLabel="Number of sets"
              options={[
                { label: '1', value: 1 },
                { label: membershipActive ? '3' : '3 🔒', value: 3 },
                { label: membershipActive ? '5' : '5 🔒', value: 5 },
                { label: membershipActive ? 'Pro Set' : 'Pro 🔒', value: 'Pro Set' },
                { label: membershipActive ? 'Fast4' : 'Fast4 🔒', value: 'Fast4' }
              ]}
              value={numSets}
              onChange={(value: any) => {
                if (!membershipActive && value !== 1) onUpgrade?.();
                else setNumSets(value);
              }}
            />
            {!membershipActive && (
              <button type="button" onClick={onUpgrade} className="mt-3 w-full rounded-xl bg-primary/5 px-3 py-2 text-xs font-bold text-primary">
                Free accounts can record 1 set. Tap a locked format to see membership options.
              </button>
            )}
          </Card>
        </section>

        {showDecidingSetOption && (
          <section className="mt-6">
            <SectionLabel>Deciding set format</SectionLabel>
            <Card className="p-4">
              <SegmentedControl ariaLabel="Deciding set format"
                options={[
                  { label: 'Full Set', value: 'Full Set' },
                  { label: 'Super Tiebreak (10pt)', value: 'Super Tiebreak' }
                ]}
                value={decidingSetFormat}
                onChange={(v: any) => setDecidingSetFormat(v)}
              />
            </Card>
          </section>
        )}

        <section className="mt-6">
          <SectionLabel>Games per set</SectionLabel>
          <Card className="p-4 pt-6">
            <input
              type="range"
              aria-label="Games per set"
              min="2"
              max="10"
              value={gamesPerSet}
              onChange={(e) => setGamesPerSet(parseInt(e.target.value))}
              className="w-full accent-primary h-1 bg-iosBg rounded-lg appearance-none cursor-pointer mb-6"
            />
            <div className="flex justify-between px-1 text-xs font-bold text-iosGray">
              {[2,3,4,5,6,7,8,9,10].map(n => (
                <span key={n} className={gamesPerSet === n ? 'text-primary' : ''}>{n}</span>
              ))}
            </div>
          </Card>
        </section>

        <section className="mt-6">
          <SectionLabel>Scoring type</SectionLabel>
          <Card className="p-4">
            <SegmentedControl ariaLabel="Scoring type"
              options={[{ label: 'Simple', value: 'Simple' }, { label: 'Shot Stats', value: 'Shot Stats' }]}
              value={scoringType}
              onChange={(v: any) => setScoringType(v)}
            />
          </Card>
        </section>

        {scoringType === 'Shot Stats' && (
          <section className="mt-6">
            <SectionLabel>Advanced tracking</SectionLabel>
            <Card className="divide-y divide-iosDivider/30">
              <div className="flex items-center px-4 py-3 justify-between gap-3">
                <div className="flex flex-col">
                  <span className="text-[16px] font-medium">Serve Placement & Type</span>
                  <span className="text-xs text-iosGray font-medium">Deuce/Ad, T/Body/Wide</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Track serve placement and type"
                  checked={trackServe}
                  onChange={e => setTrackServe(e.target.checked)}
                  className="tracking-switch" role="switch"
                />
              </div>
              <div className="flex items-center px-4 py-3 justify-between gap-3">
                <div className="flex flex-col">
                  <span className="text-[16px] font-medium">Shot Placement</span>
                  <span className="text-xs text-iosGray font-medium">Cross, Middle, Line</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Track shot placement"
                  checked={trackShotPlacement}
                  onChange={e => setTrackShotPlacement(e.target.checked)}
                  className="tracking-switch" role="switch"
                />
              </div>
              <div className="flex items-center px-4 py-3 justify-between gap-3">
                <div className="flex flex-col">
                  <span className="text-[16px] font-medium">Error Anatomy</span>
                  <span className="text-xs text-iosGray font-medium">Net, Long, Wide</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Track error anatomy"
                  checked={trackErrorType}
                  onChange={e => setTrackErrorType(e.target.checked)}
                  className="tracking-switch" role="switch"
                />
              </div>
            </Card>
          </section>
        )}

        <section className="mt-6">
          <SectionLabel>Match options</SectionLabel>
          <Card className="p-4 space-y-4">
            <SegmentedControl ariaLabel="Advantage scoring"
              options={[{ label: 'Ad Scoring', value: 'ad' }, { label: 'No-Ad Scoring', value: 'no-ad' }]}
              value={adScoring ? 'ad' : 'no-ad'}
              onChange={(v) => setAdScoring(v === 'ad')}
            />
            <SegmentedControl ariaLabel="Tie-break"
              options={[{ label: 'Tie Break', value: 'tb' }, { label: 'No Tie Break', value: 'no-tb' }]}
              value={tieBreak ? 'tb' : 'no-tb'}
              onChange={(v) => setTieBreak(v === 'tb')}
            />
          </Card>
        </section>

        <details className="optional-settings">
          <summary>Match details<span>Optional</span></summary>
           <Card className="divide-y divide-iosDivider/30">
              <label className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-[16px] font-medium">Description</span>
                <input
                  type="text"
                  placeholder="Match Description"
                  className="min-w-0 flex-1 text-right text-iosGray border-none focus:ring-0 text-[16px] bg-transparent outline-none appearance-none"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <label className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-[16px] font-medium">Round #</span>
                <input
                  type="text"
                  placeholder="e.g. Final, R16"
                  className="min-w-0 flex-1 text-right text-iosGray border-none focus:ring-0 text-[16px] bg-transparent outline-none appearance-none"
                  value={round}
                  onChange={(e) => setRound(e.target.value)}
                />
              </label>
           </Card>
        </details>

        <details className="optional-settings">
          <summary>Location and court<span>Optional</span></summary>
          <Card className="divide-y divide-iosDivider/30">
            <label className="flex items-center justify-between gap-4 px-4 py-3">
              <span className="text-[16px] font-medium">City</span>
              <input type="text" placeholder="City" value={city} onChange={e=>setCity(e.target.value)} className="min-w-0 flex-1 text-right text-iosGray border-none focus:ring-0 text-[16px] bg-transparent appearance-none" />
            </label>
            <label className="flex items-center justify-between gap-4 px-4 py-3">
              <span className="text-[16px] font-medium">State</span>
              <input type="text" placeholder="State" value={state} onChange={e=>setState(e.target.value)} className="min-w-0 flex-1 text-right text-iosGray border-none focus:ring-0 text-[16px] bg-transparent appearance-none" />
            </label>
            <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[16px] font-medium">Court Surface</span>
              <SegmentedControl ariaLabel="Court surface" className="sm:max-w-[240px]" options={[{label:'Hard', value:'Hard'}, {label:'Clay', value:'Clay'}, {label:'Grass', value:'Grass'}]} value={surface} onChange={(v: any) => setSurface(v)} />
            </div>
            <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[16px] font-medium">Court Speed</span>
              <SegmentedControl ariaLabel="Court speed" className="sm:max-w-[240px]" options={[{label:'Slow', value:'Slow'}, {label:'Neutral', value:'Neutral'}, {label:'Fast', value:'Fast'}]} value={speed} onChange={(v: any) => setSpeed(v)} />
            </div>
            <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[16px] font-medium">Court Type</span>
              <SegmentedControl ariaLabel="Court type" className="sm:max-w-[240px]" options={[{label:'Outdoor', value:'Outdoor'}, {label:'Indoor', value:'Indoor'}]} value={type} onChange={(v: any) => setType(v)} />
            </div>
          </Card>
        </details>
      </div>
    </div>
  );
};

export default SetupView;

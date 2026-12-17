import { Scoreboard } from '../components/Scoreboard';
import React from 'react';
import { Match, Player } from '../types';
import { SegmentedControl } from '../components/UI';
import { LibraryHeader, SwipeRow } from '../components/Library';
import { getScoreDetails } from '../logic/tennisLogic';

interface MatchesViewProps {
  matches: Match[];
  players: Player[];
  onNewMatch: () => void;
  onAddPlayer: () => void;
  onViewMatch: (match: Match) => void;
  onDeleteMatch: (id: string) => void;
}

function Scorecard({match, names}: {match: Match; names: string[]}) {
  const score = React.useMemo(() => getScoreDetails(match.points, match.config), [match.points, match.config]);
  return <Scoreboard score={score} config={match.config} completed={match.isCompleted} date={match.date} names={names}/>;
}

const filters = [
  {label: 'All', value: 'all'},
  {label: 'In progress', value: 'active'},
  {label: 'Completed', value: 'done'},
];

const MatchesView: React.FC<MatchesViewProps> = ({ matches, players, onNewMatch, onAddPlayer, onViewMatch, onDeleteMatch }) => {
  const [filter, setFilter] = React.useState('all');
  const [query, setQuery] = React.useState('');
  const [showMenu, setShowMenu] = React.useState(false);
  const add = React.useRef<HTMLButtonElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!showMenu) return;
    const dismiss = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setShowMenu(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [showMenu]);
  const roster = new Map(players.map(p => [p.id, p.name]));
  const visible = matches.filter(m => filter === 'all' || m.isCompleted === (filter === 'done')).map(match => {
    const c = match.config;
    const names = [
      [roster.get(c.p1Id) || c.p1Name || 'Player 1', (c.p3Id && roster.get(c.p3Id)) || c.p3Name],
      [roster.get(c.p2Id) || c.p2Name || 'Player 2', (c.p4Id && roster.get(c.p4Id)) || c.p4Name],
    ].map(pair => pair.filter(Boolean).join(' / '));
    return {match, names};
  }).filter(({match: {config}, names}) => [...names, config.round, config.city, config.state, config.description]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <LibraryHeader title="Matches" query={query} setQuery={setQuery} action={
        <div className="relative" ref={menu} onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setShowMenu(false); }}
          onKeyDown={e => { if (e.key === 'Escape') { setShowMenu(false); add.current?.focus(); } }}>
          <button ref={add} type="button" className="add-control" aria-expanded={showMenu} onClick={() => setShowMenu(!showMenu)}>
            <i className="fa-solid fa-plus" aria-hidden="true"/>Add
          </button>
          {showMenu && <div className="add-options">
            <button type="button" onClick={onNewMatch}><i className="fa-solid fa-plus" aria-hidden="true"/>New match</button>
            <button type="button" onClick={onAddPlayer}><i className="fa-solid fa-user-plus" aria-hidden="true"/>Add player</button>
          </div>}
        </div>
      }>
        <SegmentedControl options={filters} value={filter} onChange={setFilter} ariaLabel="Match status"/>
      </LibraryHeader>
      <div className="library-width library-grid">
        {visible.map(({match, names}) => (
          <SwipeRow key={match.id} label={'match between ' + names.join(' and ')}
            onOpen={() => onViewMatch(match)} onDelete={() => onDeleteMatch(match.id)}>
            <Scorecard match={match} names={names}/>
          </SwipeRow>
        ))}
        {!visible.length && <div role="status" className="library-empty">
          <p>{matches.length ? 'No matches found' : 'No matches yet'}</p>
          {matches.length ? <button onClick={() => { setFilter('all'); setQuery(''); }}>Show all matches</button>
            : <button onClick={onNewMatch}>Start your first match</button>}
        </div>}
      </div>
    </>
  );
};

export default MatchesView;

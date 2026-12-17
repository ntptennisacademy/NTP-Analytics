
import React from 'react';

import { Match, Player } from '../types';
import { LibraryHeader, SwipeRow } from '../components/Library';
import { buildPlayerProgress } from '../logic/playerProgress';
import PlayerProgressView from './PlayerProgressView';

interface PlayersViewProps {
  players: Player[];
  matches: Match[];
  membershipActive: boolean;
  onAddPlayer: () => void;
  onEditPlayer: (player: Player) => void;
  onDeletePlayer: (id: string) => void;
  onUpgrade: () => void;
}

const PlayerListItem: React.FC<{
  player: Player;
  matches: Match[];
  membershipActive: boolean;
  onOpen: () => void;
  onDelete: () => void;
}> = ({ player, matches, membershipActive, onOpen, onDelete }) => {
  const progress = React.useMemo(() => membershipActive ? buildPlayerProgress(player.id, matches) : null, [player.id, matches, membershipActive]);
  return (
    <SwipeRow label={'player ' + player.name} onOpen={onOpen} onDelete={onDelete}>
      <span className="flex items-center gap-3 pr-8">
        <span className="initial profile" aria-hidden="true">{player.name[0]}</span>
        <span className="min-w-0">
          <span className="block text-lg font-semibold tracking-tight truncate">{player.name}</span>
          {player.team && <span className="block text-sm text-iosGray truncate">{player.team}</span>}
          <span className="block text-sm text-iosGray mt-1 tabular-nums">
            {progress ? (
              progress.matches ? <>{progress.matches} {progress.matches === 1 ? 'match' : 'matches'} &middot; {progress.wins} W / {progress.losses} L</> : 'No matches yet'
            ) : <>UTR {player.utrRating.toFixed(1)} &middot; {player.hittingArm}-handed</>}
          </span>
        </span>
      </span>
    </SwipeRow>
  );
};

const PlayersView: React.FC<PlayersViewProps> = ({
  players,
  matches,
  membershipActive,
  onAddPlayer,
  onEditPlayer,
  onDeletePlayer,
  onUpgrade,
}) => {
  const [selectedPlayerId, setSelectedPlayerId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');
  const savedPlayers = players.filter(p => p.isSaved);
  const selectedPlayer = savedPlayers.find(player => player.id === selectedPlayerId);

  if (selectedPlayer) {
    return (
      <PlayerProgressView
        player={selectedPlayer}
        progress={membershipActive ? buildPlayerProgress(selectedPlayer.id, matches) : null}
        onBack={() => setSelectedPlayerId(null)}
        onEdit={() => onEditPlayer(selectedPlayer)}
        onUpgrade={onUpgrade}
      />
    );
  }

  const visible = savedPlayers.filter(p => [p.name, p.team].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <LibraryHeader title="Players" query={query} setQuery={setQuery} action={
        <button type="button" onClick={onAddPlayer} className="add-control">
          <i className="fa-solid fa-plus" aria-hidden="true"/>Add
        </button>
      }/>
      <div className="library-width library-grid">
        {visible.map(player => (
          <PlayerListItem key={player.id} player={player} matches={matches} membershipActive={membershipActive}
            onOpen={() => setSelectedPlayerId(player.id)} onDelete={() => onDeletePlayer(player.id)}/>
        ))}
        {!visible.length && <div className="library-empty" role="status">
          <p>{savedPlayers.length ? 'No players found' : 'No players saved'}</p>
          {savedPlayers.length ? <button onClick={() => setQuery('')}>Show all players</button>
            : <button onClick={onAddPlayer}>Create your first player profile</button>}
        </div>}
      </div>
    </>
  );
};

export default PlayersView;

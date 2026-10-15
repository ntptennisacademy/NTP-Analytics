
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Match, Player } from '../types';
import { Card, Header } from '../components/UI';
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
  const [isOpen, setIsOpen] = React.useState(false);
  const progress = React.useMemo(() => buildPlayerProgress(player.id, matches), [player.id, matches]);

  return (
    <div className="relative overflow-hidden group rounded-xl select-none">
      {/* Delete Action Background */}
      <div className="absolute inset-0 bg-[#FF3B30] flex justify-end items-center px-8 z-0">
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="text-white flex flex-col items-center gap-1"
        >
          <i className="fa-solid fa-trash-can text-xl"></i>
          <span className="text-[10px] font-bold uppercase tracking-widest">Delete</span>
        </button>
      </div>

      <motion.div
        drag="x"
        dragConstraints={{ left: -100, right: 0 }}
        dragElastic={0.1}
        animate={{ x: isOpen ? -100 : 0 }}
        onDragEnd={(_event: unknown, info: { offset: { x: number } }) => {
          if (info.offset.x < -40) {
            setIsOpen(true);
          } else {
            setIsOpen(false);
          }
        }}
        className="relative z-10 bg-iosBg cursor-pointer active:scale-[0.99] transition-transform duration-150"
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
          } else {
            onOpen();
          }
        }}
      >
        <Card className="p-4 flex items-center gap-4 bg-white border-none shadow-md">
          <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center text-white text-2xl font-bold uppercase ring-2 ring-primary/10 select-none">
            {player.name[0]}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-xl font-bold text-black truncate">{player.name}</h3>
            {player.team && <p className="text-[12px] text-iosGray font-semibold tracking-wide uppercase opacity-75 truncate">{player.team}</p>}
            {membershipActive ? (
              <div className="flex gap-5 text-sm text-iosGray mt-2">
                <div>
                  <div className="text-[10px] uppercase font-black tracking-tight opacity-50">Recorded</div>
                  <div className="text-black font-bold">{progress.matches} {progress.matches === 1 ? 'match' : 'matches'}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-black tracking-tight opacity-50">Record</div>
                  <div className="text-black font-semibold">{progress.matches > 0 ? `${progress.wins}-${progress.losses}` : 'No data'}</div>
                </div>
              </div>
            ) : (
              <div className="mt-2 text-sm font-semibold text-iosGray">
                UTR {player.utrRating.toFixed(1)} <span className="px-1 text-iosDivider">|</span> {player.hittingArm}-handed
              </div>
            )}
          </div>
          <i className="fa-solid fa-chevron-right text-xs text-iosGray/60" aria-hidden="true"></i>
        </Card>
      </motion.div>
    </div>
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
  const savedPlayers = players.filter(p => p.isSaved);
  const selectedPlayer = savedPlayers.find(player => player.id === selectedPlayerId);

  if (selectedPlayer) {
    return (
      <PlayerProgressView
        player={selectedPlayer}
        progress={buildPlayerProgress(selectedPlayer.id, matches)}
        membershipActive={membershipActive}
        onBack={() => setSelectedPlayerId(null)}
        onEdit={() => onEditPlayer(selectedPlayer)}
        onUpgrade={onUpgrade}
      />
    );
  }

  return (
    <div className="min-h-[100dvh]">
      <Header 
        title="Players" 
        rightAction={<button onClick={onAddPlayer} aria-label="Add player"><i className="fa-solid fa-plus"></i></button>} 
      />
      
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 p-4 sm:p-6 md:grid-cols-2">
        {savedPlayers.length === 0 ? (
          <div className="py-20 text-center text-iosGray md:col-span-2">
            <p>No players saved.</p>
            <button onClick={onAddPlayer} className="mt-4 text-primary font-semibold">Create your first player profile</button>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {savedPlayers.map(player => (
              <motion.div
                key={player.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, x: -100, transition: { duration: 0.2 } }}
                layout
              >
                <PlayerListItem 
                  player={player}
                  matches={matches}
                  membershipActive={membershipActive}
                  onOpen={() => setSelectedPlayerId(player.id)}
                  onDelete={() => onDeletePlayer(player.id)}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
      <div className="h-4 lg:h-8" />
    </div>
  );
};

export default PlayersView;

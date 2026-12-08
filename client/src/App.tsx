import { GameCanvas } from './scene/GameCanvas';
import { useStore } from './store';
import { ActionHUD } from './ui/ActionHUD';
import { FlyerOverlay, ToastOverlay } from './ui/FlyerOverlay';
import { LobbyView } from './ui/LobbyView';
import { GameModals } from './ui/Modals';
import { PlayerCardsAndChat } from './ui/PlayerCardsAndChat';

export function App() {
  const state = useStore((s) => s.state);
  const inLobby = !state || state.phase === 'lobby';

  return (
    <div className="relative h-full w-full overflow-hidden font-sans select-none">
      <GameCanvas />
      {inLobby ? (
        <LobbyView />
      ) : (
        <>
          <PlayerCardsAndChat />
          <ActionHUD />
          <GameModals />
          <FlyerOverlay />
        </>
      )}
      <ToastOverlay />
    </div>
  );
}

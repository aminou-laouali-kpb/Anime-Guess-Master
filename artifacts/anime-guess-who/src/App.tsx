import { Suspense, useEffect } from 'react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/sonner';
import { GameProvider, useGame } from '@/context/GameContext';
import { FloatingReactions } from '@/components/Reactions';
import { ConnectionStatus } from '@/components/ConnectionStatus';
import { LeaveGameDialog } from '@/components/LeaveGameButton';
import { useBackButton } from '@/hooks/use-back-button';
import { lazyScreen } from '@/lib/lazy-screen';

// Pages
import { Home } from '@/pages/Home';
import { QueueLobby } from '@/pages/QueueLobby';

// The game screens are loaded on demand to keep the first load small, and
// fetched ahead of time (see prefetchGameScreens) so they're ready when a
// match starts. import() is cached: calling it again costs nothing.
const loadSelection = () => import('@/pages/Selection');
const loadPlaying = () => import('@/pages/Playing');
const loadEnded = () => import('@/pages/Ended');
const Selection = lazyScreen(loadSelection, (m) => m.Selection);
const Playing = lazyScreen(loadPlaying, (m) => m.Playing);
const Ended = lazyScreen(loadEnded, (m) => m.Ended);

function prefetchGameScreens() {
  void loadSelection().catch(() => {});
  void loadPlaying().catch(() => {});
  // Too late to fetch it when the game ends: a redeploy may have replaced it.
  void loadEnded().catch(() => {});
}

// Fetch the game screens while the player waits for an opponent, or, on the
// home page, once the browser is idle (a game against the computer starts
// straight from there).
function usePrefetchGameScreens(phase: string) {
  useEffect(() => {
    if (phase === 'queue' || phase === 'lobby') {
      prefetchGameScreens();
      return;
    }
    if (phase !== 'home') return;
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetchGameScreens, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(prefetchGameScreens, 3000);
    return () => window.clearTimeout(id);
  }, [phase]);
}

// Shown for the instant a game screen takes to load if it wasn't prefetched.
const ScreenFallback = () => <div className="min-h-[100dvh] w-full bg-background" aria-busy="true" />;

function MainGame() {
  const { phase } = useGame();
  usePrefetchGameScreens(phase);
  useBackButton();

  switch (phase) {
    case "home":
      return <Home />;
    case "queue":
    case "lobby":
      return <QueueLobby />;
    case "selection":
      return (
        <Suspense fallback={<ScreenFallback />}>
          <Selection />
        </Suspense>
      );
    case "playing":
      return (
        <Suspense fallback={<ScreenFallback />}>
          <Playing />
        </Suspense>
      );
    case "ended":
      return (
        <Suspense fallback={null}>
          <Ended />
        </Suspense>
      );
    default:
      return <Home />;
  }
}

// See index.css: smaller on a phone held sideways.
const TOAST_OFFSET = { top: "var(--toast-top)", bottom: "var(--toast-bottom)" };

function App() {
  return (
    <ErrorBoundary>
      <GameProvider>
        <MainGame />
        <LeaveGameDialog />
        <FloatingReactions />
        <ConnectionStatus />
      </GameProvider>
      {/* Clear of the in-game header and bottom bar, so a toast never hides
          whose turn it is, the clock or the action buttons. */}
      <Toaster
        position="top-center"
        theme="light"
        richColors
        offset={TOAST_OFFSET}
        mobileOffset={TOAST_OFFSET}
      />
    </ErrorBoundary>
  );
}

export default App;

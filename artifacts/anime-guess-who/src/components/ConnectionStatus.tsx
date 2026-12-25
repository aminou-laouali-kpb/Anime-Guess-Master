import React, { useEffect, useState } from "react";
import { Loader2, Moon, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGame } from "@/context/GameContext";

// A normal page load connects well before this: no message flashes by.
const FIRST_NOTICE_MS = 2_000;
const UNREACHABLE_MS = 10_000;

// Tells the player when the link to the server is down, instead of letting
// taps silently go nowhere.
export const ConnectionStatus: React.FC = () => {
  const { isConnected, hasConnectedOnce, connectionReplaced, closedMessage, pausedForIdle, connectionNotice } =
    useGame();

  // How long we have been without a connection.
  const [wait, setWait] = useState<"short" | "long" | "unreachable">("short");
  useEffect(() => {
    if (isConnected || pausedForIdle) return;
    const timers = [
      setTimeout(() => setWait("long"), FIRST_NOTICE_MS),
      setTimeout(() => setWait("unreachable"), UNREACHABLE_MS),
    ];
    return () => {
      timers.forEach(clearTimeout);
      setWait("short");
    };
  }, [isConnected, pausedForIdle]);

  // The server closed this connection (the game was opened in another tab, or
  // the server cut us off): socket.io doesn't reconnect by itself in that case.
  if (connectionReplaced) {
    return (
      <div role="alertdialog" aria-modal="true" aria-labelledby="conn-title" aria-describedby="conn-text" className="fixed inset-0 z-[90] bg-background/95 backdrop-blur-sm flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-card border-2 border-border rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <WifiOff className="w-10 h-10 mx-auto text-muted-foreground" aria-hidden />
          <h2 id="conn-title" className="font-display text-2xl font-black">Connexion interrompue</h2>
          <p id="conn-text" className="text-sm text-muted-foreground">
            {closedMessage ?? "Cette partie est peut-être ouverte dans un autre onglet."} Recharge la page pour reprendre ici.
          </p>
          <Button autoFocus className="w-full h-12 font-bold" onClick={() => window.location.reload()}>
            Recharger
          </Button>
        </div>
      </div>
    );
  }

  const text = isConnected
    ? null
    : pausedForIdle
      ? "En pause après un long moment sans activité. Touche l’écran pour reprendre."
      : connectionNotice
        ?? (wait === "unreachable"
          ? "Serveur injoignable : nouvel essai automatique…"
          : hasConnectedOnce
            ? "Connexion perdue : reconnexion…"
            : wait === "long" ? "Connexion au serveur…" : null);
  if (!text) return null;

  return (
    // A pill between the two top corners, which hold the Back and leave buttons.
    <div className="fixed top-2 inset-x-16 z-[80] flex justify-center pointer-events-none">
      <div role="status" className="bg-amber-100 text-amber-950 border-2 border-amber-300 rounded-2xl shadow-lg px-3 py-1.5 text-xs sm:text-sm font-bold flex items-center gap-2">
        {pausedForIdle
          ? <Moon className="w-4 h-4 shrink-0" aria-hidden />
          : <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden />}
        {text}
      </div>
    </div>
  );
};

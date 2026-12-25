import React, { useEffect } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useGame } from "@/context/GameContext";

// Lets a player quit a game in progress, with a confirmation (LeaveGameDialog).
export const LeaveGameButton: React.FC<{ className?: string; label?: string }> = ({ className, label }) => {
  const { setLeavePromptOpen } = useGame();
  return (
    <Button
      variant="ghost"
      size={label ? "default" : "icon"}
      aria-label={label ? undefined : "Abandonner la partie"}
      title="Abandonner"
      className={className}
      onClick={() => setLeavePromptOpen(true)}
    >
      <Flag className="w-5 h-5" aria-hidden /> {label}
    </Button>
  );
};

// The confirmation, opened by the button above or by the browser's Back
// button. During play the server counts leaving as a loss (except against the
// computer).
export const LeaveGameDialog: React.FC = () => {
  const { phase, roomMode, opponentConnected, lastChanceFor, myPlayerId, pendingQuestion, leavePromptOpen, setLeavePromptOpen, leaveGame } = useGame();
  const inGame = phase === "selection" || phase === "playing";
  useEffect(() => {
    if (!inGame) setLeavePromptOpen(false);
  }, [inGame, setLeavePromptOpen]);
  // A question must be answered in time: it takes over from the confirmation,
  // which would otherwise cover it.
  useEffect(() => {
    if (pendingQuestion) setLeavePromptOpen(false);
  }, [pendingQuestion, setLeavePromptOpen]);
  // On my last chance the opponent has already found my character: leaving is
  // a loss even if they are away.
  const opponentMayForfeit = !opponentConnected && lastChanceFor !== myPlayerId;

  return (
    <AlertDialog open={leavePromptOpen && inGame} onOpenChange={setLeavePromptOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Abandonner la partie ?</AlertDialogTitle>
          <AlertDialogDescription>
            {roomMode === "bot"
              ? "Tu reviendras à l’accueil. Cette partie d’entraînement ne compte pas."
              : phase === "selection"
                ? "Tu reviendras à l’accueil et ton adversaire sera prévenu."
                : opponentMayForfeit
                  ? "Ton adversaire est déconnecté. Si tu pars et qu’il revient à temps, la partie comptera comme une défaite pour toi ; sinon, comme une victoire."
                  : "Ton adversaire gagnera la partie et elle comptera comme une défaite dans tes statistiques."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Continuer à jouer</AlertDialogCancel>
          <AlertDialogAction onClick={leaveGame} className="bg-red-600 hover:bg-red-700">
            Abandonner
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

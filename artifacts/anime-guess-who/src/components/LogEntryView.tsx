import React from "react";
import { Character } from "@workspace/api-client-react";
import { ShieldCheck, MessageCircleQuestion } from "lucide-react";
import { GameLogEntry } from "@/lib/socket";
import { questionText } from "@/lib/questions";

interface LogEntryViewProps {
  log: GameLogEntry;
  myPlayerId: string | null;
  opponentName: string | undefined;
  characters: Character[];
  lastChance?: boolean; // the last guess of the game: missing it costs no life
  children?: React.ReactNode; // an action about this entry
}

export const LogEntryView: React.FC<LogEntryViewProps> = ({ log, myPlayerId, opponentName: opponentNameProp, characters, lastChance = false, children }) => {
  // The opponent's name isn't known yet right after a page reload.
  const opponentName = opponentNameProp ?? "Adversaire";
  if (log.type === "qna") {
    const askerName = log.askerId === myPlayerId ? "Toi" : opponentName;
    const text = log.verified && log.attribute && log.value
      ? questionText(log.attribute, log.value)
      : log.question;
    return (
      <div className="bg-muted/50 p-3 rounded-lg text-sm border border-border">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="font-bold text-primary">{askerName} :</span>
          {log.verified ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-green-800">
              <ShieldCheck className="w-3 h-3" /> Vérifiée
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-muted-foreground">
              <MessageCircleQuestion className="w-3 h-3" /> Non vérifiée
            </span>
          )}
        </div>
        <p className="italic mb-2 [overflow-wrap:anywhere]">« {text} »</p>
        <div className="flex items-center gap-2 font-black uppercase">
          Réponse :
          <span className={log.answer === "yes" ? "text-green-700" : "text-red-700"}>
            {log.answer === "yes" ? "oui" : "non"}
          </span>
        </div>
        {children}
      </div>
    );
  }

  if (log.type === "guess") {
    const attempt = log.guesserId === myPlayerId ? "Tu as tenté" : `${opponentName} a tenté`;
    const guessedChar = characters.find(c => c.id === log.guessedCharacterId);
    if (log.correct) {
      return (
        <div className="bg-green-500/10 p-3 rounded-lg text-sm border border-green-600/30">
          <div className="font-bold text-green-800 mb-1">{attempt} :</div>
          <p className="font-bold">{guessedChar?.name}</p>
          <div className="text-green-800 font-black uppercase mt-1">Trouvé !</div>
        </div>
      );
    }
    return (
      <div className="bg-red-500/10 p-3 rounded-lg text-sm border border-red-500/30">
        <div className="font-bold text-red-700 mb-1">{attempt} :</div>
        <p className="font-bold">{guessedChar?.name}</p>
        <div className="text-red-700 font-black uppercase mt-1">Raté !{!lastChance && " Une vie en moins."}</div>
      </div>
    );
  }

  const name = log.playerId === myPlayerId ? "Toi" : opponentName;
  return (
    <div className="bg-amber-500/10 p-3 rounded-lg text-sm border border-amber-500/30">
      <div className="font-bold text-amber-800">{name} : temps écoulé{!lastChance && " — une vie en moins"}.</div>
    </div>
  );
};

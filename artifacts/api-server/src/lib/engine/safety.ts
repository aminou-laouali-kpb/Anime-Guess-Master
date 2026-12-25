import { REPORT_REASONS } from "@workspace/game-protocol";
import { MAX_BLOCKED, blockKeyOf } from "../moderation";
import { saveReport } from "../reports";
import { MAX_KEPT_FREE_QUESTIONS, MAX_REPORTS_PER_SESSION } from "./config";
import { opponentOf } from "./rooms";
import type { Engine, Player, Room, Session } from "./state";

// Protection between players: report or block an opponent, and never bring two
// players together again once one of them blocked the other.

export function blockedBetween(a: Session, b: Session): boolean {
  return a.blocked.has(b.blockKey) || b.blocked.has(a.blockKey);
}

export function opponentBlocked(ctx: Engine, room: Room, player: Player): boolean {
  const me = ctx.sessions.get(player.token);
  const opponent = opponentOf(room, player);
  const them = opponent && ctx.sessions.get(opponent.token); // none for the computer
  return Boolean(me && them && blockedBetween(me, them));
}

export function keepFreeQuestion(room: Room, asker: Player, question: string): void {
  room.freeQuestions.push({ askerId: asker.id, question });
  if (room.freeQuestions.length > MAX_KEPT_FREE_QUESTIONS) room.freeQuestions.shift();
}

// The human opponent, still there or gone.
function reportable(room: Room, player: Player): Player | null {
  const opponent = opponentOf(room, player) ?? room.departed;
  return opponent && !opponent.isBot && opponent.id !== player.id ? opponent : null;
}

/** True when the report was taken, false when this player sent too many, null when there is nobody to report. */
export function reportOpponent(session: Session, room: Room, player: Player, reason: unknown): boolean | null {
  const opponent = reportable(room, player);
  if (!opponent) return null;
  if (session.reportsSent >= MAX_REPORTS_PER_SESSION) return false;
  session.reportsSent += 1;
  saveReport({
    reporterToken: session.profileToken,
    reportedToken: opponent.profileToken,
    reason: REPORT_REASONS.find((r) => r === reason) ?? "other",
    roomCode: room.code,
    name: opponent.name,
    questions: room.freeQuestions.filter((q) => q.askerId === opponent.id).map((q) => q.question),
  });
  return true;
}

export function blockOpponent(session: Session, room: Room, player: Player): { blockKey: string; name: string } | null {
  const opponent = reportable(room, player);
  if (!opponent) return null;
  const blockKey = blockKeyOf(opponent.profileToken);
  if (session.blocked.size < MAX_BLOCKED) session.blocked.add(blockKey);
  return { blockKey, name: opponent.name };
}

import { useEffect, useRef } from "react";
import { useGame } from "@/context/GameContext";

// The screens share one address, so the Back button (or the Android gesture)
// used to leave the site in the middle of a game. Away from the home page, one
// extra history entry catches it: Back closes the open dialog, asks before
// quitting a game, and returns home from the other screens.

const MARK = "animeWhoScreen";
const marked = () => Boolean((window.history.state as Record<string, unknown> | null)?.[MARK]);
const pushMark = () => window.history.pushState({ ...window.history.state, [MARK]: true }, "");

// Closes the dialog on top, if it is one the player may close.
function closeOpenDialog(): boolean {
  const open = [
    ...document.querySelectorAll('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-drawer="open"]'),
  ];
  const top = open[open.length - 1];
  if (!top || top.hasAttribute("data-no-dismiss")) return false;
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  return true;
}

export function useBackButton(): void {
  const { phase, leaveGame, setLeavePromptOpen } = useGame();
  const away = phase !== "home";
  const latest = useRef({ phase, leaveGame, setLeavePromptOpen });
  useEffect(() => {
    latest.current = { phase, leaveGame, setLeavePromptOpen };
  });

  const wasAway = useRef(false);
  useEffect(() => {
    if (away) {
      wasAway.current = true;
      if (!marked()) pushMark(); // still there after a page reload
      // The back() below lands a little later: a game started meanwhile would
      // lose its entry, so check again once the browser has settled.
      const id = setTimeout(() => {
        if (!marked()) pushMark();
      }, 300);
      return () => clearTimeout(id);
    }
    if (!marked()) return;
    // No dead Back press left on the home page. After a reload, the home page
    // shows for an instant before the game comes back: wait and see.
    const id = setTimeout(() => {
      if (marked()) window.history.back();
    }, wasAway.current ? 0 : 5000);
    return () => clearTimeout(id);
  }, [away]);

  useEffect(() => {
    const onPopState = () => {
      const { phase, leaveGame, setLeavePromptOpen } = latest.current;
      if (phase === "home" || marked()) return;
      const inGame = phase === "selection" || phase === "playing";
      if (closeOpenDialog()) {
        pushMark();
      } else if (inGame) {
        pushMark();
        setLeavePromptOpen(true);
      } else {
        leaveGame();
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
}

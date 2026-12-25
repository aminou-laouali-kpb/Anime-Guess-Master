import * as React from 'react';

// Radix gives the focus back to a dialog's Trigger. Ours open from state, with
// no Trigger, so the focus fell back to the top of the page. Render
// <RememberFocus> inside the dialog and use `restoreFocus` as onCloseAutoFocus.
export function useRestoreFocus() {
  const opener = React.useRef<HTMLElement | null>(null);
  const restoreFocus = React.useCallback((event: Event) => {
    event.preventDefault();
    const target = opener.current;
    const usable = target?.isConnected && !target.matches(':disabled') && target !== document.body;
    (usable ? target : document.querySelector<HTMLElement>('h1[tabindex="-1"]'))?.focus({ preventScroll: true });
  }, []);
  return { opener, restoreFocus };
}

export function RememberFocus({ opener }: { opener: React.RefObject<HTMLElement | null> }) {
  // Before layout effects and autoFocus: the focus hasn't moved yet.
  React.useInsertionEffect(() => {
    opener.current = document.activeElement as HTMLElement | null;
  }, [opener]);
  return null;
}

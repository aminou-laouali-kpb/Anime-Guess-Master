// The room code of an invite link (?code=ABC234). Read once when the page
// opens and kept until it is used or dismissed: the server may first bring
// back the screen of an older game, which used to lose the code.

// Room codes are 6 letters or digits. Players may also paste a whole invite
// link into the box: keep only the code.
export function normalizeCode(input: string): string {
  const fromLink = input.match(/[?&]code=([A-Za-z0-9]+)/)?.[1];
  return (fromLink ?? input).replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6);
}

export function codeFromSearch(search: string): string {
  const code = new URLSearchParams(search).get("code");
  return code ? normalizeCode(code) : "";
}

let pending = "";
if (typeof window !== "undefined") {
  pending = codeFromSearch(window.location.search);
  if (pending) window.history.replaceState(window.history.state, "", window.location.pathname);
}

export const pendingInvite = () => pending;
export const clearInvite = () => {
  pending = "";
};

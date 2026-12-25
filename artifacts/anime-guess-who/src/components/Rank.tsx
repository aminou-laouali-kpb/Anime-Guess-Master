import React from "react";

// A place in the ranking: 1ᵉʳ, 2ᵉ, 3ᵉ…
export const Rank: React.FC<{ rank: number }> = ({ rank }) => (
  <>{rank}<sup>{rank === 1 ? "er" : "e"}</sup></>
);

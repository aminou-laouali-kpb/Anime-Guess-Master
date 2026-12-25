import React, { useState } from "react";
import { Character } from "@workspace/api-client-react";
import { Portrait } from "@/components/CharacterCard";
import { CharacterSheet } from "@/components/CharacterSheet";
import { cn } from "@/lib/utils";

// Small reminder of my own secret character; tap to see the full card.
export const MyCharacterChip: React.FC<{ character: Character | undefined; className?: string }> = ({ character, className }) => {
  const [open, setOpen] = useState(false);
  if (!character) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Ton personnage secret : ${character.name}. Voir sa fiche`}
        className={cn(
          "relative shrink-0 w-11 h-[52px] short:h-11 rounded-lg overflow-hidden border-2 border-primary shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
          className,
        )}
      >
        <Portrait character={character} size="sm" />
      </button>
      <CharacterSheet
        character={character}
        title="Ton personnage secret"
        description="C’est lui que ton adversaire doit deviner."
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
};

import React from "react";
import type { Character } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CharacterCard } from "@/components/CharacterCard";

// A character's full card, with every trait a question can be about.
export const CharacterSheet: React.FC<{
  character: Character | undefined;
  title?: string;
  description?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}> = ({ character, title, description, open, onOpenChange }) => (
  <Dialog open={open && Boolean(character)} onOpenChange={onOpenChange}>
    {character && (
      <DialogContent className="max-w-xs short:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl pr-8">{title ?? character.name}</DialogTitle>
          <DialogDescription>{description ?? "Sa fiche, sur laquelle le jeu se base pour répondre."}</DialogDescription>
        </DialogHeader>
        <div className="mx-auto w-full max-w-[220px]">
          <CharacterCard character={character} />
        </div>
      </DialogContent>
    )}
  </Dialog>
);

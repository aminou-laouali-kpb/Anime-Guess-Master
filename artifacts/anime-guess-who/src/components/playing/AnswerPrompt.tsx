import React, { useRef } from "react";
import { Check, X } from "lucide-react";
import type { Character } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Countdown } from "@/components/Countdown";
import { ATTRIBUTES, traitLabel } from "@/lib/questions";
import { cn } from "@/lib/utils";

// The question pops up on its own, maybe under a finger or a key already on
// its way: what is pressed this soon wasn't meant as an answer.
const IGNORE_PRESSES_MS = 500;

// The opponent asked me a free question: answer yes or no (can't be dismissed).
export const AnswerPrompt: React.FC<{
  question: string | null;
  deadline: number | undefined;
  myCharacter: Character | undefined;
  offline: boolean;
  onAnswer: (answer: "yes" | "no") => void;
}> = ({ question, deadline, myCharacter, offline, onAnswer }) => {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openedAt = useRef(0);
  const answer = (value: "yes" | "no") => {
    if (Date.now() - openedAt.current >= IGNORE_PRESSES_MS) onAnswer(value);
  };

  return (
    <Dialog open={!!question} onOpenChange={() => {}}>
      <DialogContent
        hideClose
        data-no-dismiss
        className="sm:max-w-md flex flex-col p-0 gap-0 overflow-hidden"
        // On the title, not on OUI: the next Space or Enter would answer.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          openedAt.current = Date.now();
          titleRef.current?.focus();
        }}
      >
        {/* Only the text scrolls: OUI and NON are always in view. */}
        <DialogHeader className="text-center min-h-0 overflow-y-auto p-6 pb-4 short:p-4 short:pb-2">
          <DialogTitle ref={titleRef} tabIndex={-1} className="font-display text-2xl uppercase text-secondary focus:outline-none">
            Question reçue !
          </DialogTitle>
          <DialogDescription className="text-lg font-bold text-foreground mt-4 short:mt-1 [overflow-wrap:anywhere]">
            « {question} »
          </DialogDescription>
          {myCharacter && (
            <div className="text-sm mt-2 rounded-lg bg-muted/60 p-2">
              <p className="font-bold">
                Ton personnage : <span className="text-primary">{myCharacter.name}</span>
                <span className="text-muted-foreground font-normal"> ({myCharacter.anime})</span>
              </p>
              <p>
                {ATTRIBUTES.filter(({ key }) => key !== "anime").map(({ key }) => traitLabel(key, myCharacter[key])).join(" · ")}
              </p>
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-1">
            Réponds honnêtement : ton personnage et toutes tes réponses seront révélés à la fin.
          </p>
        </DialogHeader>
        <div className="shrink-0 border-t border-border p-4 short:p-2">
          <Countdown deadline={deadline}>
            {(seconds, urgent) => (
              <p className={cn("text-sm text-center font-bold mb-2 tabular-nums", urgent ? "text-red-600" : "text-muted-foreground")}>
                Réponds dans les {seconds} s ou tu perds une vie
              </p>
            )}
          </Countdown>
          <div className="flex gap-4">
            <Button className="flex-1 h-14 short:h-11 bg-green-700 hover:bg-green-800 text-xl font-bold" disabled={offline} onClick={() => answer("yes")}>
              <Check className="w-6 h-6 mr-2" /> OUI
            </Button>
            <Button className="flex-1 h-14 short:h-11 bg-red-600 hover:bg-red-700 text-xl font-bold" disabled={offline} onClick={() => answer("no")}>
              <X className="w-6 h-6 mr-2" /> NON
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

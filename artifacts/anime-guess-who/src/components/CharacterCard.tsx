import React, { useEffect, useRef, useState } from "react";
import { Character } from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { capitalize, fr } from "@/lib/fr";
import { valueLabel } from "@/lib/questions";
import { User, Skull, Star, Shield } from "lucide-react";

interface CharacterCardProps {
  character: Character;
  selected?: boolean;
  eliminated?: boolean;
  onClick?: () => void;
  // Same as onClick but receives the character's id, so the parent can pass
  // ONE stable function to all 24 cards (and the memoized cards don't redraw).
  onPick?: (id: string) => void;
  // Long press, right click or the I key: show the full card. Must be stable too.
  onInspect?: (id: string) => void;
  className?: string;
  size?: "sm" | "md" | "lg";
  // What tapping the card does, for screen readers. "select": choose this
  // character (pressed = chosen). "eliminate": cross it out on the board
  // (pressed = crossed out).
  action?: "select" | "eliminate";
}

const alignmentColors: Record<string, string> = {
  hero: "bg-blue-500/10 text-blue-600 border-blue-200 dark:border-blue-900",
  villain: "bg-red-500/10 text-red-600 border-red-200 dark:border-red-900",
  antihero: "bg-purple-500/10 text-purple-600 border-purple-200 dark:border-purple-900",
  neutral: "bg-gray-500/10 text-gray-600 border-gray-200 dark:border-gray-800",
};

const getAlignmentIcon = (alignment: string) => {
  switch (alignment.toLowerCase()) {
    case "hero": return <Shield className="w-3 h-3" />;
    case "villain": return <Skull className="w-3 h-3" />;
    case "antihero": return <Star className="w-3 h-3" />;
    default: return <User className="w-3 h-3" />;
  }
};

const LONG_PRESS_MS = 450;

// Stable color per character for the no-image fallback.
function hueFor(id: string): number {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return hash;
}

function initials(name: string): string {
  return name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

export const Portrait: React.FC<{ character: Character; size: "sm" | "md" | "lg" }> = ({ character, size }) => {
  const [failed, setFailed] = useState(false);
  const hue = hueFor(character.id);

  if (character.imageUrl && !failed) {
    return (
      <img
        src={character.imageUrl}
        alt=""
        // Eager: the 24 cards of a board are on screen (or one scroll away)
        // as soon as it's dealt, and lazy loading waited for layout first.
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setFailed(true)}
        className="absolute inset-0 w-full h-full object-cover object-top"
      />
    );
  }

  return (
    <div
      aria-hidden
      className="absolute inset-0 flex items-center justify-center pb-[35%] font-display font-black text-white/90"
      style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${(hue + 50) % 360} 70% 35%))` }}
    >
      <span className={size === "sm" ? "text-3xl" : "text-5xl"}>{initials(character.name)}</span>
    </div>
  );
};

const CharacterCardView: React.FC<CharacterCardProps> = ({
  character,
  selected = false,
  eliminated = false,
  onClick,
  onPick,
  onInspect,
  className,
  size = "md",
  action = "select",
}) => {
  const interactive = Boolean(onClick || onPick);
  // A long press opens the sheet; the click that ends it must do nothing else.
  const pressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inspected = useRef(false);
  const cancelPress = () => clearTimeout(pressTimer.current);
  useEffect(() => cancelPress, []);
  const inspect = () => {
    cancelPress();
    inspected.current = true;
    onInspect?.(character.id);
  };
  const inspectProps = onInspect && {
    onPointerDown: () => {
      inspected.current = false;
      cancelPress();
      pressTimer.current = setTimeout(inspect, LONG_PRESS_MS);
    },
    onPointerUp: cancelPress,
    onPointerLeave: cancelPress,
    onPointerCancel: cancelPress, // the finger is scrolling
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      inspect();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      inspected.current = false;
      if (e.key.toLowerCase() === "i" && !e.ctrlKey && !e.metaKey && !e.altKey) inspect();
    },
    "aria-keyshortcuts": "I",
  };
  const handleClick = () => {
    if (inspected.current) {
      inspected.current = false;
      return;
    }
    onClick?.();
    onPick?.(character.id);
  };
  const alignmentClass = alignmentColors[character.alignment?.toLowerCase()] || alignmentColors.neutral;
  const compact = size === "sm";

  const content = (
    <>
      <div className={cn("relative w-full aspect-[3/4] bg-muted overflow-hidden", compact ? "short:aspect-square" : "short:aspect-[4/3]")}>
        <Portrait character={character} size={size} />
        {/* Name over the picture, like the board game */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-2 pt-6 pb-1.5 text-left">
          {/* Long names ("Ippo Makunouchi") wrap inside small cards instead of overflowing. */}
          <h3 className={cn("font-display font-bold leading-tight text-white drop-shadow line-clamp-2 [overflow-wrap:anywhere]", compact ? "text-xs" : "text-base")}>
            {character.name}
          </h3>
          <p className={cn("text-white/90 font-semibold uppercase tracking-wide truncate drop-shadow", compact ? "text-[11px] short:hidden" : "text-xs")}>
            {character.anime}
          </p>
        </div>
        {eliminated && (
          <div className="eliminated-overlay font-display text-6xl tracking-tighter" aria-hidden>
            X
          </div>
        )}
      </div>

      {!compact && (
        <div className="p-2 flex flex-col gap-1.5 text-left">
          <div className="grid grid-cols-2 gap-1">
            <div className="flex flex-col bg-muted/30 rounded p-1">
              <span className="text-[11px] uppercase text-muted-foreground font-bold">Cheveux</span>
              <span className="font-semibold text-xs truncate">{capitalize(valueLabel("hairColor", character.hairColor))}</span>
            </div>
            <div className="flex flex-col bg-muted/30 rounded p-1">
              <span className="text-[11px] uppercase text-muted-foreground font-bold">Yeux</span>
              <span className="font-semibold text-xs truncate">{capitalize(fr.eyes(character.eyeColor))}</span>
            </div>
            <div className="flex flex-col bg-muted/30 rounded p-1">
              <span className="text-[11px] uppercase text-muted-foreground font-bold">Âge</span>
              <span className="font-semibold text-xs truncate">{capitalize(valueLabel("ageRange", character.ageRange))}</span>
            </div>
            <div className="flex flex-col bg-muted/30 rounded p-1">
              <span className="text-[11px] uppercase text-muted-foreground font-bold">Espèce</span>
              <span className="font-semibold text-xs">{capitalize(fr.species(character.species))}</span>
            </div>
          </div>
          <div className="text-xs font-semibold text-muted-foreground">
            {capitalize(fr.gender(character.gender))} • rôle {fr.role(character.role)}
          </div>
          <div className={cn("flex items-center justify-center gap-1 py-0.5 rounded-md text-xs font-bold uppercase", alignmentClass)}>
            {getAlignmentIcon(character.alignment)}
            {fr.alignment(character.alignment)}
          </div>
        </div>
      )}
    </>
  );

  const classes = cn(
    "relative block w-full rounded-xl border-2 overflow-hidden bg-card text-card-foreground select-none [-webkit-touch-callout:none]",
    interactive && "cursor-pointer anime-card-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/50",
    selected && "border-primary ring-4 ring-primary/20",
    !selected && "border-card-border",
    eliminated && "eliminated-card",
    className
  );

  if (!interactive) return <div className={classes}>{content}</div>;

  return (
    <button
      type="button"
      onClick={handleClick}
      {...inspectProps}
      className={classes}
      // The state is given once, by aria-pressed; the label says what pressing means.
      aria-label={action === "eliminate"
        ? `Écarter ${character.name} (${character.anime})`
        : `${character.name} (${character.anime})`}
      aria-pressed={action === "eliminate" ? eliminated : selected}
    >
      {content}
    </button>
  );
};

// Redraw a card only when its own data changes.
export const CharacterCard = React.memo(CharacterCardView);

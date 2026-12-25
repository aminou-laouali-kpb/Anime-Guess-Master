import React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGame } from "@/context/GameContext";
import { playAlert } from "@/lib/alerts";

// Turns the game's sounds and vibrations on or off (remembered).
export const SoundToggle: React.FC<{ className?: string }> = ({ className }) => {
  const { soundsMuted, setSoundsMuted } = useGame();
  const label = soundsMuted ? "Activer les sons et vibrations" : "Couper les sons et vibrations";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      className={className}
      onClick={() => {
        setSoundsMuted(!soundsMuted);
        if (soundsMuted) playAlert("turn"); // so the player hears what they get
      }}
    >
      {soundsMuted ? <VolumeX className="w-5 h-5" aria-hidden /> : <Volume2 className="w-5 h-5" aria-hidden />}
    </Button>
  );
};

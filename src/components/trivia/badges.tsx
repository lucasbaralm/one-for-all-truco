import { Bot } from "lucide-react";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { LETTERS } from "@/lib/trivia/config";

// The four options are told apart by letter, shape and color, never by color alone.

export const OPTION_COLOR = ["#e0457b", "#0ea5a4", "#e07b12", "#5b6ef5"] as const;

const SHAPES = [
  // star
  "M12 1.8l3 6.6 7.2.8-5.4 4.8 1.5 7.1L12 17.500l-6.300 3.600 1.500-7.100L1.800 9.200l7.200-.8z",
  // drop
  "M12 1.500c3.600 4.700 7.300 8.700 7.300 13.200A7.300 7.300 0 0 1 12 22a7.300 7.300 0 0 1-7.300-7.300C4.700 10.200 8.400 6.200 12 1.500z",
  // heart
  "M12 21.600C5.600 16.600 1.600 13 1.600 8.500c0-3.300 2.500-5.700 5.600-5.700 1.900 0 3.700.9 4.800 2.500 1.100-1.600 2.900-2.500 4.800-2.500 3.100 0 5.600 2.400 5.600 5.700 0 4.500-4 8.100-10.400 13.100z",
  // crown
  "M1.600 6l5.300 4.200L12 2l5.100 8.200L22.400 6l-2 15.500H3.600z",
] as const;
/** Where the middle of each shape is, for the letter to sit on. */
const LETTER_TOP = ["0.1em", "0.22em", "-0.08em", "0.32em"] as const;

/** The medallion of an option: its letter on its shape. */
export function OptionBadge({ option }: { option: number }) {
  return (
    <span className="tv-badge" aria-hidden>
      <svg viewBox="0 0 24 24">
        <path d={SHAPES[option]} fill="currentColor" />
      </svg>
      <b style={{ top: LETTER_TOP[option] }}>{LETTERS[option]}</b>
    </span>
  );
}

export function Face({ player, className }: { player: { name: string; avatarUrl?: string | null; bot?: string }; className: string }) {
  if (!player.bot) return <PlayerAvatar avatarUrl={player.avatarUrl} name={player.name} className={className} />;
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-emerald-500 text-emerald-950 ${className}`}>
      <Bot className="h-2/3 w-2/3" />
    </span>
  );
}

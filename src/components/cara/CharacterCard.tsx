"use client";

import { memo, useState } from "react";
import { Character, POKEMON_TYPES, SERIES, characterOf, dexLabel, initials } from "@/lib/cara/catalog";

// One character card: the picture (Pokémon official artwork, or the anime character's photo, or its initials on the
// series color when there is no photo), the name and, for Pokémon, the dex number and types. Flipped down it shows
// the back, with the name small so the player can still stand it back up. All sizes follow the card's own width
// (container query units), so the same card works on a 30 card board and as the big "your character" card.

export type CardMark = "mine" | "theirs" | "guessed" | null;

/** The picture alone (also used in the dialogs and on the round result). */
export function CharacterPicture({ character, className = "" }: { character: Character; className?: string }) {
  const [src, setSrc] = useState(character.image);
  const [failed, setFailed] = useState(false);
  const series = character.series ? SERIES[character.series] : null;
  const isPokemon = character.deck === "pokemon";
  return (
    <span
      className={`cara-pic ${isPokemon ? "cara-pic-pokemon" : "cara-pic-anime"} ${className}`}
      style={series ? { background: `linear-gradient(160deg, ${series.color}, #18181b 85%)` } : undefined}
    >
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote pictures (PokeAPI sprites, Fandom wikis) at many sizes: next/image would only add a quota to spend
        <img
          src={src}
          alt=""
          style={character.imagePosition ? { objectPosition: character.imagePosition } : undefined}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => {
            if (character.fallbackImage && src !== character.fallbackImage) setSrc(character.fallbackImage);
            else setFailed(true);
          }}
        />
      ) : (
        <span className="cara-initials" aria-hidden>
          {initials(character.name)}
        </span>
      )}
    </span>
  );
}

interface CardProps {
  id: string;
  down: boolean;
  /** "mine" = my secret character; "theirs" = the other's (shown after the round); "guessed" = the final guess. */
  mark?: CardMark;
  /** What a click does (null = not clickable). */
  onClick?: (() => void) | null;
  /** Guess mode: the card is highlighted as a choice. */
  choosing?: boolean;
  /** Round over: this card is one of the two secret characters. */
  highlight?: boolean;
  dim?: boolean;
}

export const CharacterCard = memo(function CharacterCard({ id, down, mark = null, onClick = null, choosing = false, highlight = false, dim = false }: CardProps) {
  const c = characterOf(id);
  if (!c) return <span className="cara-card" />;
  const series = c.series ? SERIES[c.series] : null;
  const label = `${c.name}${c.dex ? ` ${dexLabel(c.dex)}` : ""}${series ? ` (${series.label})` : ""}${down ? ", virado pra baixo" : ""}`;
  const body = (
    <span className="cara-card-inner">
      <span className="cara-face" style={series ? { borderColor: series.color } : undefined}>
        <CharacterPicture character={c} />
        {c.dex && <span className="cara-dex">{dexLabel(c.dex)}</span>}
        {series && (
          <span className="cara-series" title={series.label}>
            {series.emoji}
          </span>
        )}
        {c.types && (
          <span className="cara-types">
            {c.types.map((t) => (
              <span key={t} className="cara-type" style={{ background: POKEMON_TYPES[t].color }}>
                {POKEMON_TYPES[t].label}
              </span>
            ))}
          </span>
        )}
        <span className="cara-name" title={c.name}>
          {c.name}
        </span>
        {mark === "mine" && <span className="cara-mark cara-mark-mine">você</span>}
        {mark === "theirs" && <span className="cara-mark cara-mark-theirs">era esse</span>}
      </span>
      <span className={`cara-back ${c.deck === "pokemon" ? "cara-back-pokemon" : "cara-back-anime"}`}>
        <span className="cara-back-logo" aria-hidden>
          ?
        </span>
        <span className="cara-back-name">{c.name}</span>
      </span>
    </span>
  );
  const common = {
    "data-cara-card": id,
    "data-down": down ? "true" : "false",
    "data-mark": mark ?? undefined,
    "data-choosing": choosing ? "true" : undefined,
    "data-highlight": highlight ? "true" : undefined,
    "data-dim": dim ? "true" : undefined,
    title: c.name,
  };
  if (!onClick) {
    return (
      <span className="cara-card" role="img" aria-label={label} {...common}>
        {body}
      </span>
    );
  }
  return (
    <button type="button" className="cara-card" aria-label={label} aria-pressed={down} onClick={onClick} {...common}>
      {body}
    </button>
  );
});

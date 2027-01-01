import { motion } from "framer-motion";
import { SUITS, rankOf, suitOf } from "@/lib/vinteum/engine";

// The deck of the 21, drawn here: plain numbers with one big suit, and three figures of our own (straw hat, flower, crown).
// The height comes from --v21-card (vinteum.css); everything else follows it.

type Suit = (typeof SUITS)[number];
const SUIT_NAME: Record<Suit, string> = { "♠": "espadas", "♥": "copas", "♦": "ouros", "♣": "paus" };
const RANK_NAME: Record<string, string> = { A: "ás", J: "valete", Q: "dama", K: "rei" };
const INK: Record<Suit, string> = { "♠": "#1c1917", "♣": "#1c1917", "♥": "#c92a2a", "♦": "#c92a2a" };

export const cardName = (card: number) => `${RANK_NAME[rankOf(card)] ?? rankOf(card)} de ${SUIT_NAME[suitOf(card)]}`;

/** The suit in a 24x24 box (a drawing, not a character: some phones turn ♥ into an emoji). */
export function SuitShape({ suit }: { suit: Suit }) {
  if (suit === "♥") return <path d="M12 21.5C4 15 1.5 11.4 1.5 7.4 1.5 4.2 4 2.2 6.6 2.2 9 2.2 11 3.6 12 5.6 13 3.6 15 2.2 17.4 2.2 20 2.2 22.5 4.2 22.5 7.4 22.5 11.4 20 15 12 21.5Z" />;
  if (suit === "♦") return <path d="M12 1.2 20.6 12 12 22.8 3.4 12Z" />;
  const stem = "M10.9 13h2.2c.1 5 1.2 8 2.9 9.5H8c1.7-1.5 2.8-4.5 2.9-9.5Z";
  if (suit === "♣")
    return (
      <g>
        <circle cx="12" cy="6.6" r="5" />
        <circle cx="6.4" cy="13.8" r="5" />
        <circle cx="17.6" cy="13.8" r="5" />
        <path d={stem} />
      </g>
    );
  return (
    <g>
      <path d="M12 1.2C16 7 22.2 10 22.2 14.8 22.2 17.8 20 19.4 17.6 19.4 15.4 19.4 13.4 18 12 15.6 10.6 18 8.6 19.4 6.4 19.4 4 19.4 1.8 17.8 1.8 14.8 1.8 10 8 7 12 1.2Z" />
      <path d={stem} />
    </g>
  );
}

/** What stands for J, Q and K, in a 24x24 box. */
function Figure({ rank, ink }: { rank: string; ink: string }) {
  if (rank === "J")
    return (
      <g stroke={ink} strokeWidth="0.7" strokeLinejoin="round">
        <ellipse cx="12" cy="16" rx="11" ry="3.6" fill="#e9b949" />
        <path d="M6.2 15.4C6.2 8.4 8 5 12 5s5.8 3.4 5.8 10.4c-3.4 1.4-8.2 1.4-11.6 0Z" fill="#f4d58d" />
        <path d="M6.2 13.2c3.4 1.3 8.2 1.3 11.6 0v2.3c-3.4 1.3-8.2 1.3-11.6 0Z" fill={ink} />
        <path d="M3 17.2c5 1.6 13 1.6 18 0M8.5 8.6c2 .8 5 .8 7 0" fill="none" />
      </g>
    );
  if (rank === "Q")
    return (
      <g stroke={ink} strokeWidth="0.6">
        <path d="M12 14v8.5M12 19c-2.5 0-4-1.2-4.6-3M12 20.5c2.5 0 4-1.2 4.6-3" fill="none" stroke="#2f6b3a" strokeWidth="1.2" />
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <ellipse key={a} cx="12" cy="4.6" rx="2.7" ry="3.6" fill="#f08c6c" transform={`rotate(${a} 12 8.6)`} />
        ))}
        <circle cx="12" cy="8.6" r="2.5" fill="#f4d58d" />
      </g>
    );
  return (
    <g stroke={ink} strokeWidth="0.7" strokeLinejoin="round">
      <path d="M3.5 18 2.2 7.2l5.2 4L12 3.8l4.6 7.4 5.2-4L20.5 18Z" fill="#f2c14e" />
      <rect x="3.5" y="18" width="17" height="3.2" rx="0.8" fill={ink} />
      <circle cx="2.2" cy="6.6" r="1.3" fill="#f08c6c" />
      <circle cx="12" cy="3.2" r="1.5" fill="#f08c6c" />
      <circle cx="21.8" cy="6.6" r="1.3" fill="#f08c6c" />
    </g>
  );
}

function Face({ card }: { card: number }) {
  const rank = rankOf(card);
  const suit = suitOf(card);
  const ink = INK[suit];
  const corner = (
    <g fill={ink}>
      <text x="10" y="17.5" textAnchor="middle" fontSize={rank === "10" ? 15 : 17} fontWeight="900" letterSpacing={rank === "10" ? -1.5 : 0}>
        {rank}
      </text>
      <svg x="4.5" y="20" width="11" height="11" viewBox="0 0 24 24">
        <SuitShape suit={suit} />
      </svg>
    </g>
  );
  const figure = rank === "J" || rank === "Q" || rank === "K";
  return (
    <svg viewBox="0 0 60 84" className="h-full w-full" aria-hidden="true">
      <rect x="0.75" y="0.75" width="58.5" height="82.5" rx="6" fill="#fffaf0" stroke="#d6c7a8" strokeWidth="1.5" />
      {corner}
      <g transform="rotate(180 30 42)">{corner}</g>
      <svg x={figure ? 14 : 13} y={figure ? 23 : 25} width={figure ? 32 : 34} height={figure ? 36 : 34} viewBox="0 0 24 24" fill={ink}>
        {figure ? <Figure rank={rank} ink={ink} /> : <SuitShape suit={suit} />}
      </svg>
    </svg>
  );
}

function Back() {
  return (
    <svg viewBox="0 0 60 84" className="h-full w-full" aria-hidden="true">
      <rect x="0.75" y="0.75" width="58.5" height="82.5" rx="6" fill="#fffaf0" stroke="#d6c7a8" strokeWidth="1.5" />
      <rect x="4.5" y="4.5" width="51" height="75" rx="3.5" fill="#9a3412" />
      <g fill="none" stroke="#f2c14e" strokeWidth="1.1" opacity="0.85">
        {[0, 1, 2, 3, 4].map((i) => (
          <path key={i} d={`M4.5 ${12 + i * 15}l12.75-7.5 12.75 7.5 12.75-7.5 12.75 7.5`} />
        ))}
      </g>
      <circle cx="30" cy="42" r="11" fill="#9a3412" stroke="#f2c14e" strokeWidth="1.5" />
      <text x="30" y="47" textAnchor="middle" fontSize="14" fontWeight="900" fill="#f2c14e">
        21
      </text>
    </svg>
  );
}

/** `card` null = face down. `delay` (s) = its place in the deal; negative = it was on the table and turns up. */
export function PlayingCard({ card, delay = 0 }: { card: number | null; delay?: number }) {
  return (
    <motion.div
      className="v21-card"
      role="img"
      aria-label={card === null ? "carta virada" : cardName(card)}
      data-card={card === null ? "back" : `${rankOf(card)}${suitOf(card)}`}
      initial={card === null || delay >= 0 ? { x: 90, y: -50, rotate: 25, opacity: 0 } : { rotateY: 90 }}
      animate={{ x: 0, y: 0, rotate: 0, rotateY: 0, opacity: 1 }}
      transition={{ duration: 0.28, delay: Math.max(0, delay), ease: "easeOut" }}
    >
      {card === null ? <Back /> : <Face card={card} />}
    </motion.div>
  );
}

/** The cards side by side; when they don't fit, each one slides under the next and still shows its corner (vinteum.css). */
export function Hand({ cards, round, turned = false }: { cards: readonly (number | null)[]; round: number; turned?: boolean }) {
  return (
    <div className="v21-hand">
      {cards.map((c, i) => (
        <div key={`${round}-${i}`} className="v21-place">
          {/* the first two come in the deal, one after the other; `turned` = the second one was already there, face down */}
          <PlayingCard key={c === null ? "back" : "face"} card={c} delay={turned && i === 1 ? -1 : i < 2 ? i * 0.16 : 0} />
        </div>
      ))}
    </div>
  );
}

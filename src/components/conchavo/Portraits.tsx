// The people of Arraial do Cochicho, drawn for this game in the manner of a cordel woodcut: cream paper, thick black ink
// carved with light lines, and one color per person. viewBox 100 x 118 for every drawing.

import type { ReactNode } from "react";
import type { Char } from "@/lib/conchavo/cards";
import { CHAR_INFO } from "@/lib/conchavo/labels";

export const INK = "#1c1410";
export const PAPER = "#f5e8ca";

const line = { stroke: INK, strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const thin = { stroke: INK, strokeWidth: 1.5, strokeLinecap: "round", fill: "none" } as const;
/** A cut in a black area: the paper showing through. */
const cut = { stroke: PAPER, strokeWidth: 1.5, strokeLinecap: "round", fill: "none" } as const;

/** Rays behind the head, like a gouged sun. */
function Rays({ y = 46, color }: { y?: number; color: string }) {
  return (
    <g stroke={color} strokeWidth="2.4" strokeLinecap="round" opacity="0.75">
      {Array.from({ length: 13 }, (_, i) => {
        const a = Math.PI * (1.08 - (i * 1.16) / 12);
        const [c, s] = [Math.cos(a), -Math.sin(a)];
        const from = 34 + (i % 2) * 4;
        return <line key={i} x1={(50 + c * from).toFixed(1)} y1={(y + s * from).toFixed(1)} x2={(50 + c * 66).toFixed(1)} y2={(y + s * 66).toFixed(1)} />;
      })}
    </g>
  );
}

function Head({ children, skin = PAPER }: { children?: ReactNode; skin?: string }) {
  return (
    <g>
      <path d="M42 64v14h16V64z" fill={skin} {...line} />
      <path d="M43 71l8 3M44 74l6 3" {...thin} />
      <path d="M32 44c0-17 36-17 36 0 0 17-7 28-18 28S32 61 32 44z" fill={skin} {...line} />
      {/* the carved shadow of one cheek */}
      <path d="M61 50l5-2M60 54l5.5-2.5M58.5 58l5.5-2.8M56.5 62l5-2.8" {...thin} />
      {children}
    </g>
  );
}
const Eye = ({ x, look = 0 }: { x: number; look?: number }) => (
  <g>
    <path d={`M${x - 5} 47q5-5.5 10 0q-5 4-10 0z`} fill={PAPER} stroke={INK} strokeWidth="1.7" />
    <circle cx={x + look} cy="46.6" r="2.1" fill={INK} />
  </g>
);
const Nose = () => <path d="M50 45l-3.2 10.5q2.8 2 5.8.4" {...thin} strokeWidth="2" />;

function Sanfoneiro({ c }: { c: string }) {
  return (
    <>
      <Rays color={c} />
      <path d="M14 118q2-34 28-40h16q26 6 28 40z" fill={INK} />
      <path d="M22 108l5-14M29 112l3-12M78 108l-5-14M71 112l-3-12" {...cut} />
      <Head>
        <Eye x={42} />
        <Eye x={58} />
        <Nose />
        <path d="M37 60q6-5 13-1.5Q57 55 63 60q-6 3.5-13 1.3Q43 63.5 37 60z" fill={INK} />
        <path d="M45 65.5q5 3 10 0" {...thin} />
      </Head>
      {/* leather hat: a half moon turned up, with a star */}
      <path d="M22 36Q50 2 78 36q-10-4-28-4t-28 4z" fill={c} {...line} />
      <path d="M22 36q28-9 56 0l-3 4.5q-25-7-50 0z" fill={INK} />
      <path d="M50 15l2.3 5 5.4.6-4 3.7 1.1 5.3L50 27l-4.8 2.6 1.1-5.3-4-3.7 5.4-.6z" fill={PAPER} stroke={INK} strokeWidth="1.2" />
      <path d="M33 28l3-5M67 28l-3-5" {...thin} />
      {/* the accordion */}
      <path d="M12 84h17v30H12zM71 84h17v30H71z" fill={PAPER} {...line} />
      <path d="M29 86l7 4 7-4 7 4 7-4 7 4 7-4v26l-7-4-7 4-7-4-7 4-7-4-7 4z" fill={c} {...line} />
      <path d="M36 90v18M43 86v26M50 90v18M57 86v26M64 90v18" stroke={INK} strokeWidth="2" />
      <path d="M12 91h9M12 97h9M12 103h9M12 109h9" stroke={INK} strokeWidth="2.2" />
      {[90, 97, 104, 110].map((y) => (
        <g key={y} fill={INK}>
          <circle cx="76.5" cy={y} r="1.7" />
          <circle cx="82.5" cy={y} r="1.7" />
        </g>
      ))}
    </>
  );
}

function Fofoqueira({ c }: { c: string }) {
  return (
    <>
      {/* leaning out of a window with its shutters open */}
      <path d="M4 6h15v100H4zM81 6h15v100H81z" fill={INK} />
      <path d="M7 14h9M7 21h9M7 28h9M7 35h9M7 42h9M7 49h9M7 56h9M7 63h9M7 70h9M7 77h9M84 14h9M84 21h9M84 28h9M84 35h9M84 42h9M84 49h9M84 56h9M84 63h9M84 70h9M84 77h9" {...cut} strokeWidth="2" />
      <path d="M20 118q1-32 24-40h12q23 8 24 40z" fill={INK} />
      <path d="M33 104q4-9 9-13M39 110q2-7 6-11" {...cut} />
      <Head>
        <Eye x={42} look={2.6} />
        <Eye x={58} look={2.6} />
        <path d="M36 40q6-5 11-1.5M53 38.5q6-3 11 2" {...thin} strokeWidth="2.2" />
        <Nose />
        <ellipse cx="50" cy="63" rx="4" ry="3.3" fill={INK} />
      </Head>
      {/* scarf with dots, tied under the chin */}
      <path d="M29 52Q24 12 50 12t21 40q-1-17-8-21-13 6-26 0-7 4-8 21z" fill={c} {...line} />
      {[[36, 24], [46, 19], [56, 20], [65, 26], [31, 36], [69, 38], [50, 27]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" fill={PAPER} />
      ))}
      <path d="M41 77l9 5 9-5 3 9-12-2-12 2z" fill={c} {...line} />
      <circle cx="30.5" cy="58" r="3" fill={PAPER} {...line} strokeWidth="1.8" />
      {/* the hand that hides the secret from nobody */}
      <path d="M66 100q-3-16-1-25 1-9 1-14 3-2.5 4 1l.5 8 2-10q3.5-1.5 3.8 2l-1.5 10 4-7q3.5-.5 2.7 3l-4.5 11q-1 9 0 21z" fill={PAPER} {...line} strokeWidth="2.2" />
      <path d="M4 106h92v12H4z" fill={PAPER} {...line} />
      <path d="M12 112h20M40 112h30M78 112h10" {...thin} />
    </>
  );
}

function Trambiqueiro({ c }: { c: string }) {
  return (
    <>
      <g {...thin} strokeWidth="2" opacity="0.55">
        <path d="M8 20q6-7 12 0t12 0M68 14q6-7 12 0t12 0M4 44q6-7 12 0M84 46q6-7 12 0M6 68q6-7 12 0M82 72q6-7 12 0" />
      </g>
      <path d="M12 118q2-34 30-40h16q28 6 30 40z" fill={c} {...line} />
      <path d="M42 78l8 14 8-14 6 5-9 35h-10l-9-35z" fill={PAPER} {...line} />
      <path d="M47 86h6l2 6-3 22h-4l-3-22z" fill={INK} />
      <path d="M20 108l6-16M27 114l4-13M80 108l-6-16" {...thin} strokeWidth="2" />
      <Head>
        <Eye x={42} />
        {/* the wink */}
        <path d="M53 47q5 4 10 0M54 50l-1 2M58 51v2M62 50l1 2" {...thin} strokeWidth="2" />
        <path d="M36 41l9-3M54 37l9 4" {...thin} strokeWidth="2.6" />
        <Nose />
        <path d="M41 60q5-4 9-1.5Q54 56 59 60" {...thin} strokeWidth="2" />
        <path d="M43 65q8 4 14-2l9 4" {...thin} strokeWidth="2" />
      </Head>
      {/* the tilted hat */}
      <g transform="rotate(-9 50 30)">
        <path d="M31 32q-1-23 10-23 5 0 9 4 4-4 9-4 11 0 10 23z" fill={PAPER} {...line} />
        <path d="M31 32q0-5 .6-8h36.8q.6 3 .6 8z" fill={INK} />
        <path d="M17 34q33-9 66 0-6 7-33 7t-33-7z" fill={PAPER} {...line} />
        <path d="M27 36q23 4 46 0" {...thin} />
      </g>
      {/* three cards up the sleeve */}
      <g {...line} strokeWidth="2">
        <rect x="62" y="82" width="15" height="22" rx="2" fill={PAPER} transform="rotate(-16 70 104)" />
        <rect x="66" y="82" width="15" height="22" rx="2" fill={PAPER} transform="rotate(4 74 104)" />
        <rect x="70" y="83" width="15" height="22" rx="2" fill={PAPER} transform="rotate(24 78 105)" />
      </g>
      <path d="M85 88l3.2 5-5 3.2-3.2-5z" fill={c} />
      <path d="M60 118q0-13 9-16 10-3 18 1 6 4 5 15z" fill={PAPER} {...line} />
      <path d="M69 104v7M76 103v7M83 105v6" {...thin} />
    </>
  );
}

function Boiadeiro({ c }: { c: string }) {
  return (
    <>
      <Rays y={42} color={c} />
      <path d="M10 118q2-34 32-40h16q30 6 32 40z" fill={INK} />
      <path d="M18 104l7-10M24 110l6-9M82 104l-7-10M76 110l-6-9" {...cut} />
      <Head>
        <Eye x={42} />
        <Eye x={58} />
        <path d="M35 42q6-4 12-1M53 41q6-3 12 1" {...thin} strokeWidth="3" />
        <Nose />
        <path d="M33 52q1 22 17 22t17-22q-4 8-9 7-4-2-8-1.5-4-.5-8 1.5-5 1-9-7z" fill={INK} />
        <path d="M38 63l2 5M44 67l1.5 4.5M56 67l-1.5 4.5M62 63l-2 5M50 68v4" {...cut} />
        <path d="M46 62.5q4 1.8 8 0" stroke={PAPER} strokeWidth="2" fill="none" strokeLinecap="round" />
      </Head>
      {/* wide straw hat */}
      <path d="M33 31q1-20 17-20t17 20z" fill={PAPER} {...line} />
      <path d="M4 32q12 3 28-2h36q16 5 28 2-10 12-46 12T4 32z" fill={PAPER} {...line} />
      <path d="M33 31q17 4 34 0v-5q-17 4-34 0z" fill={c} stroke={INK} strokeWidth="1.6" />
      <path d="M14 36l6 2M26 38l7 1.5M80 38l6-2M67 39.5l7-1.5M42 18l-2 6M50 16v7M58 18l2 6" {...thin} />
      <path d="M36 76q14 9 28 0l-3 8-11 13-11-13z" fill={c} {...line} />
      {[[44, 82], [51, 84], [57, 81], [50, 90]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.5" fill={PAPER} />)}
      {/* the ox that goes ahead */}
      <path d="M8 92q-6-10 3-15 0 8 8 10h12q8-2 8-10 9 5 3 15l-7 2-2 14q-8 9-16 0l-2-14z" fill={PAPER} {...line} strokeWidth="2.3" />
      <circle cx="20" cy="98" r="1.7" fill={INK} />
      <circle cx="30" cy="98" r="1.7" fill={INK} />
      <path d="M20 107q5 3.5 10 0M22 104v.5M28 104v.5M25 87v8" {...thin} />
    </>
  );
}

/** A sprig with pairs of leaves, growing up from (0, 0). */
const Sprig = ({ c, transform }: { c: string; transform: string }) => (
  <g transform={transform}>
    <path d="M0 0V-40" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
    {[-8, -16, -24, -32].map((y) => (
      <g key={y} fill={c} stroke={INK} strokeWidth="1.3">
        <path d={`M0 ${y}q-9 0-11-8 9-1 11 8z`} />
        <path d={`M0 ${y}q9 0 11-8-9-1-11 8z`} />
      </g>
    ))}
    <path d="M0-39q-5-5 0-12 5 7 0 12z" fill={c} stroke={INK} strokeWidth="1.3" />
  </g>
);

function Benzedeira({ c }: { c: string }) {
  return (
    <>
      <circle cx="50" cy="42" r="33" fill="none" stroke={c} strokeWidth="2.4" strokeDasharray="1 6" strokeLinecap="round" />
      <circle cx="50" cy="42" r="39" fill="none" stroke={c} strokeWidth="2.4" strokeDasharray="7 6" strokeLinecap="round" opacity="0.7" />
      <path d="M14 118q0-32 30-40h12q30 8 30 40z" fill={INK} />
      <path d="M50 14q-26 0-26 34 0 26-4 34 12-2 18-9h24q6 7 18 9-4-8-4-34 0-34-26-34z" fill={INK} />
      <path d="M29 40q-1 20-4 32M33 30q-3 6-3.5 14M71 40q1 20 4 32M67 30q3 6 3.5 14" {...cut} />
      <Head>
        {/* eyes closed, praying */}
        <path d="M37 47q5 4.5 10 0M53 47q5 4.5 10 0" {...thin} strokeWidth="2.2" />
        <path d="M36 41q5-3 10-.5M54 40.5q5-2.5 10 .5M44 35q6-2 12 0M45 32q5-1.5 10 0M37 54l3 2M37 58l3 1" {...thin} />
        <Nose />
        <path d="M44 64q3-2 6-.5 3-1.5 6 .5M46 67.5q4 1.5 8 0" {...thin} strokeWidth="2" />
      </Head>
      <path d="M31 38Q33 16 50 16t19 22q-8-11-19-11t-19 11z" fill={PAPER} {...line} />
      <path d="M38 27q5-6 12-6.5M43 28q4-3 8-3.5" {...thin} />
      {/* beads */}
      <g fill={PAPER} stroke={INK} strokeWidth="1.2">
        {[[35, 82], [39, 88], [44, 92], [50, 93.5], [56, 92], [61, 88], [65, 82]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.7" />)}
      </g>
      <Sprig c={c} transform="translate(34 112) rotate(-24)" />
      <Sprig c={c} transform="translate(66 112) rotate(24)" />
      <path d="M38 118q0-12 12-14 12 2 12 14z" fill={PAPER} {...line} />
      <path d="M46 107v8M50 105v10M54 107v8" {...thin} />
    </>
  );
}

function Delegada({ c }: { c: string }) {
  return (
    <>
      <g stroke={c} strokeWidth="2.6" opacity="0.6">
        <path d="M10 4v66M20 4v60M30 4v26M70 4v26M80 4v60M90 4v66" />
      </g>
      {/* hair tied back */}
      <path d="M29 40q-4 26 2 36l10-6V40zM71 40q4 26-2 36l-10-6V40z" fill={INK} />
      <path d="M32 48q-2 12 1 22M68 48q2 12-1 22" {...cut} />
      <path d="M12 118q2-33 30-40h16q28 7 30 40z" fill={c} {...line} />
      <path d="M42 78l8 10 8-10 6 6-9 12-5-6-5 6-9-12z" fill={PAPER} {...line} strokeWidth="2.2" />
      <path d="M50 92v26" {...thin} strokeWidth="2" />
      <path d="M14 98l12-8 5 4-14 9zM86 98l-12-8-5 4 14 9z" fill={INK} />
      <Head>
        <Eye x={42} />
        <Eye x={58} />
        <path d="M35 39l11 3.5M65 39l-11 3.5" {...thin} strokeWidth="3" />
        <Nose />
        <path d="M43 63.5h14" {...thin} strokeWidth="2.6" />
        <path d="M46 67h8" {...thin} />
      </Head>
      {/* the cap */}
      <path d="M26 24Q28 8 50 7t24 17l-5 9q-19-5-38 0z" fill={c} {...line} />
      <path d="M31 33q19-5 38 0l1 5q-20-6-40 0z" fill={INK} />
      <path d="M29 38q21-7 42 0 1 5-3 6-18-6-36 0-4-1-3-6z" fill={INK} />
      <path d="M36 40q14-3.5 28 0" {...cut} />
      <path d="M50 11l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6-5.1-2.8-5.1 2.8 1.1-5.6-4.2-3.9 5.7-.7z" fill={PAPER} stroke={INK} strokeWidth="1.3" />
      {/* badge and whistle */}
      <path d="M66 98q5 2 9 0 1 11-4.5 14Q65 109 66 98z" fill={PAPER} {...line} strokeWidth="1.8" />
      <circle cx="70.5" cy="104" r="1.8" fill={INK} />
      <path d="M41 88q-10 8-10 18" {...thin} />
      <path d="M26 105h11v5q-5 5-10 1z" fill={PAPER} {...line} strokeWidth="1.8" />
    </>
  );
}

const DRAWINGS: Record<Char, (props: { c: string }) => ReactNode> = { sanfoneiro: Sanfoneiro, fofoqueira: Fofoqueira, trambiqueiro: Trambiqueiro, boiadeiro: Boiadeiro, benzedeira: Benzedeira, delegada: Delegada };

export function Portrait({ char, className }: { char: Char; className?: string }) {
  const Drawing = DRAWINGS[char];
  return (
    <svg viewBox="0 0 100 118" className={className} role="img" aria-label={CHAR_INFO[char].name} preserveAspectRatio="xMidYMid slice">
      <rect width="100" height="118" fill={PAPER} />
      <Drawing c={CHAR_INFO[char].color} />
    </svg>
  );
}

/** The back of a card: the moon over a mandacaru cactus, the only witness of every whisper in town. */
export function CardBack({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 140" className={className} aria-hidden preserveAspectRatio="xMidYMid slice">
      <rect width="100" height="140" fill={INK} />
      <rect x="7" y="7" width="86" height="126" rx="4" fill="none" stroke={PAPER} strokeWidth="2.5" />
      <circle cx="68" cy="36" r="15" fill={PAPER} />
      <circle cx="75" cy="31" r="13" fill={INK} />
      <path d="M43 122V58q0-8 7-8t7 8v64zM43 98H33q-8 0-8-8V76q0-5 5-5t5 5v10h8zM57 90h9V76q0-5 5-5t5 5v16q0 8-8 8H57z" fill={PAPER} />
      <path d="M50 58v58M30 78v10M71 78v12M46.5 64v50M53.5 64v50" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 122h76" stroke={PAPER} strokeWidth="3" strokeLinecap="round" />
      <path d="M20 26h.1M34 18h.1M44 34h.1M26 48h.1M84 56h.1M18 62h.1" stroke={PAPER} strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

export function Coin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="10.3" fill="#e0a526" stroke={INK} strokeWidth="2.2" />
      <circle cx="12" cy="12" r="6.6" fill="none" stroke={INK} strokeWidth="1.2" strokeDasharray="1.5 1.7" />
      <path d="M12 8v8M9.5 10.5 12 8l2.5 2.5" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

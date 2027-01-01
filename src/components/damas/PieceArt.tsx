import { Piece, isKing, sideOf } from "@/lib/damas/board";

// The pieces: turned wood discs with carved grooves and a flower in the middle. A king is two discs stacked, with an inlaid
// gold crown.

const WOOD = {
  white: { top: "#f3dfb2", edge: "#a9793f", groove: "#b88a4c", rim: "#fff4d8" },
  black: { top: "#6d2a1a", edge: "#2f0f08", groove: "#3c140b", rim: "#b8634a" },
} as const;

function Disc({ cy, wood, flower }: { cy: number; wood: (typeof WOOD)["white" | "black"]; flower: boolean }) {
  return (
    <>
      <circle cx="50" cy={cy + 6} r="40" fill={wood.edge} />
      <circle cx="50" cy={cy} r="40" fill={wood.top} stroke={wood.edge} strokeWidth="1.5" />
      <circle cx="50" cy={cy} r="35.5" fill="none" stroke={wood.groove} strokeWidth="4.5" strokeDasharray="3.4 3.04" />
      <circle cx="50" cy={cy} r="29" fill="none" stroke={wood.groove} strokeWidth="2.4" />
      <circle cx="50" cy={cy + 1.6} r="29" fill="none" stroke={wood.rim} strokeWidth="1" opacity="0.6" />
      {flower && (
        <g fill={wood.groove}>
          {[0, 45, 90, 135].map((a) => (
            <ellipse key={a} cx="50" cy={cy} rx="4.6" ry="20" transform={`rotate(${a} 50 ${cy})`} opacity="0.75" />
          ))}
          <circle cx="50" cy={cy} r="6.5" fill={wood.top} />
          <circle cx="50" cy={cy} r="2.6" />
        </g>
      )}
      <path d={`M17 ${cy - 12} A35.5 35.5 0 0 1 48 ${cy - 35.5}`} fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity="0.4" />
    </>
  );
}

export function PieceArt({ piece, className = "" }: { piece: Piece; className?: string }) {
  const side = sideOf(piece);
  if (!side) return null;
  const wood = WOOD[side];
  const king = isKing(piece);
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <ellipse cx="52" cy="60" rx="42" ry="38" fill="#000" opacity="0.32" />
      {king ? (
        <>
          <Disc cy={53} wood={wood} flower={false} />
          <Disc cy={43} wood={wood} flower={false} />
          <g transform="translate(0 -7)">
            <path d="M31 61 L27.5 39 L40 48.5 L50 32 L60 48.5 L72.5 39 L69 61 Z" fill="#ffd24a" stroke="#7a4b05" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M31.8 66.5 H68.2" stroke="#7a4b05" strokeWidth="7.4" strokeLinecap="round" />
            <path d="M31.8 66.5 H68.2" stroke="#ffd24a" strokeWidth="3.6" strokeLinecap="round" />
            {[[27.5, 38], [50, 31], [72.5, 38]].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="3.4" fill="#fff0b8" stroke="#7a4b05" strokeWidth="1.8" />
            ))}
          </g>
        </>
      ) : (
        <Disc cy={47} wood={wood} flower />
      )}
    </svg>
  );
}

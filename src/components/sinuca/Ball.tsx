import { BALL_R } from "@/lib/sinuca/physics";
import { ballColor } from "@/lib/sinuca/feed";

// A ball, drawn around (0, 0) with the size it has on the table. The number is in its own group (`.sinuca-spot`), which the
// table moves around the ball while it rolls.

export function BallArt({ ball, turned = false }: { ball: number; turned?: boolean }) {
  const color = ballColor(ball);
  const striped = ball > 8;
  return (
    <>
      <circle r={BALL_R} fill={striped || ball === 0 ? "#fbf9f0" : color} />
      {striped && <path d={`M${-BALL_R * 0.86} ${-BALL_R * 0.5} A${BALL_R} ${BALL_R} 0 0 0 ${-BALL_R * 0.86} ${BALL_R * 0.5} L${BALL_R * 0.86} ${BALL_R * 0.5} A${BALL_R} ${BALL_R} 0 0 0 ${BALL_R * 0.86} ${-BALL_R * 0.5} Z`} fill={color} transform={turned ? "rotate(90)" : undefined} />}
      <g className="sinuca-spot">
        {ball === 0 ? (
          <circle r={2.2} fill="#d9534f" />
        ) : (
          <g transform={turned ? "rotate(90)" : undefined}>
            <circle r={7.2} fill="#fffdf6" />
            <text textAnchor="middle" dominantBaseline="central" y={0.4} fontSize={ball > 9 ? 8.6 : 10} fontWeight={900} fill="#17171b" letterSpacing={ball > 9 ? -0.6 : 0}>
              {ball}
            </text>
          </g>
        )}
      </g>
      <circle r={BALL_R} fill="url(#sinuca-shade)" />
      <ellipse cx={-4.4} cy={-5.6} rx={4} ry={2.7} fill="#fff" opacity={0.75} transform="rotate(-35 -4.4 -5.6)" />
    </>
  );
}

/** The gradient every ball uses; once per drawing. */
export function BallShade() {
  return (
    <radialGradient id="sinuca-shade" cx="0.36" cy="0.32" r="0.78">
      <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
      <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
      <stop offset="1" stopColor="#000" stopOpacity="0.5" />
    </radialGradient>
  );
}

/** A little ball outside the table (the cards of each side). `down` = already pocketed. */
export function MiniBall({ ball, down }: { ball: number; down: boolean }) {
  return (
    <svg viewBox="-15 -15 30 30" className={`sinuca-mini ${down ? "is-down" : ""}`} aria-hidden>
      <defs>
        <BallShade />
      </defs>
      <BallArt ball={ball} />
    </svg>
  );
}

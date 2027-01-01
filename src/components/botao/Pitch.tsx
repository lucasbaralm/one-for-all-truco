"use client";

import { type PointerEvent as ReactPointerEvent, type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { type Look, PULL_MAX, aimLine, flickFrom, fullPull, grab, powerOf, roomToEdge, sizeOf, toPicture, toPitch } from "@/lib/botao/aim";
import { SIDE_COLOR } from "@/lib/botao/feed";
import { type Scene, still } from "@/lib/botao/film";
import { BALL_R, BUTTON_R, GOAL_BOTTOM, GOAL_TOP, KEEPER_R, PER_SIDE, PITCH_H, PITCH_W, type Point, type SideId, type Table, sideOfButton } from "@/lib/botao/physics";

// The table seen from above, in SVG. The pieces are moved by hand (draw), many times a second and without React; React only
// draws the table itself and the aim. Everything is placed with toPicture, so numbers stay upright whatever way it is turned.

export interface PitchHandle {
  draw: (scene: Scene) => void;
}

interface PitchProps {
  ref: Ref<PitchHandle>;
  /** Whose way of looking: this side attacks to the right, or up on a tall screen. */
  side: SideId;
  table: Table;
  /** My turn, and everything has stopped. */
  canFlick: boolean;
  onFlick: (flick: { button: number; vx: number; vy: number }) => void;
  cheer: SideId | null;
}

interface Drag {
  button: number;
  pointer: number;
  /** Where the finger went down: on the pitch and on the screen. */
  from: Point;
  start: Point;
  /** How far it went back since, and the pull that gives full power in that direction. */
  pull: Point;
  full: number;
}

const DARK: Record<SideId, string> = { home: "#8a3206", away: "#0b4a86" };
const LIGHT: Record<SideId, string> = { home: "#ffb27a", away: "#8fcbff" };
const ALL = Array.from({ length: PER_SIDE * 2 }, (_, i) => i);
/** Full power this many pixels before the edge of the screen: a finger never gets to the very last one. */
const EDGE_PX = 10;
/** From green (a tap) to red (full power). */
const heat = (power: number) => `hsl(${Math.round(130 - power * 130)} 90% 58%)`;

export function Pitch({ ref, side, table, canFlick, onFlick, cheer }: PitchProps) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  /** Its children, in this order: the two keepers, the ten buttons and the ball. */
  const pieces = useRef<SVGGElement>(null);
  const scene = useRef<Scene | null>(null);
  const [standing, setStanding] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const look: Look = { side, standing };
  const { w, h } = sizeOf(look);

  // Lying down or standing up: whichever way the pitch comes out bigger in this space.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const lying = sizeOf({ side: "home", standing: false });
      const fit = (a: number, b: number) => Math.min(el.clientWidth / a, el.clientHeight / b);
      setStanding(fit(lying.h, lying.w) > fit(lying.w, lying.h));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const place = (s: Scene) => {
    [s.keepers.home, s.keepers.away, ...s.buttons, s.ball].forEach((p, i) => {
      const at = toPicture(p, look);
      pieces.current?.children[i]?.setAttribute("transform", `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)})`);
    });
  };
  useImperativeHandle(ref, () => ({
    draw: (s) => {
      scene.current = s;
      place(s);
    },
  }));
  // Turned (or drawn for the first time): puts everything back where it was.
  useLayoutEffect(() => {
    place(scene.current ?? still(table));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, standing]);

  const pointOf = (e: ReactPointerEvent): Point | null => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return toPitch(p, look);
  };
  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!canFlick || drag || e.button !== 0) return;
    const p = pointOf(e);
    const button = p && grab(table, side, p);
    if (!p || button === null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ button, pointer: e.pointerId, from: p, start: { x: e.clientX, y: e.clientY }, pull: { x: 0, y: 0 }, full: PULL_MAX });
  };
  const pulled = (d: Drag, e: ReactPointerEvent): Drag => {
    const p = pointOf(e);
    if (!p) return d;
    const room = roomToEdge(d.start, { x: e.clientX, y: e.clientY }, window.innerWidth, window.innerHeight) - EDGE_PX;
    return { ...d, pull: { x: p.x - d.from.x, y: p.y - d.from.y }, full: fullPull(room / (svg.current?.getScreenCTM()?.a ?? 1)) };
  };
  const move = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    setDrag(pulled(drag, e));
  };
  const up = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const last = pulled(drag, e);
    const v = flickFrom(last.pull, last.full);
    setDrag(null);
    if (v && canFlick) onFlick({ button: drag.button, ...v });
  };

  // The turn may end (time is up) with the finger still down: no more aim, and letting go does nothing.
  const aim = canFlick ? drag : null;
  const line = (points: Point[]) => points.map((p) => toPicture(p, look)).map((p) => `${p.x},${p.y}`).join(" ");
  const rect = (x: number, y: number, x2: number, y2: number) => {
    const a = toPicture({ x, y }, look);
    const b = toPicture({ x: x2, y: y2 }, look);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
  };
  const center = toPicture({ x: PITCH_W / 2, y: PITCH_H / 2 }, look);

  return (
    <div ref={box} className="botao-box">
      <svg
        ref={svg}
        viewBox={`0 0 ${w} ${h}`}
        className={`botao-pitch ${canFlick ? "is-mine" : ""}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => setDrag(null)}
        role="img"
        aria-label="Mesa de futebol de botão"
        data-botao-pitch={standing ? "standing" : "lying"}
        data-side={side}
        data-can-flick={canFlick}
      >
        <defs>
          <linearGradient id="bt-wood" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a8713d" />
            <stop offset="0.5" stopColor="#7d4a22" />
            <stop offset="1" stopColor="#5b3214" />
          </linearGradient>
          <pattern id="bt-grain" width="180" height="22" patternUnits="userSpaceOnUse">
            <path d="M0 6 Q45 2 90 6 T180 6 M0 16 Q60 20 110 15 T180 16" fill="none" stroke="#3a1f0c" strokeOpacity="0.28" strokeWidth="1.6" />
          </pattern>
          <pattern id="bt-net" width="11" height="11" patternUnits="userSpaceOnUse">
            <path d="M0 0L11 11M11 0L0 11" stroke="#fff" strokeOpacity="0.4" strokeWidth="1.1" />
          </pattern>
          <radialGradient id="bt-light" cx="0.5" cy="0.45" r="0.75">
            <stop offset="0" stopColor="#fff" stopOpacity="0.14" />
            <stop offset="1" stopColor="#000" stopOpacity="0.22" />
          </radialGradient>
          {(["home", "away"] as const).map((s) => (
            <radialGradient key={s} id={`bt-${s}`} cx="0.36" cy="0.3" r="0.85">
              <stop offset="0" stopColor={LIGHT[s]} />
              <stop offset="0.45" stopColor={SIDE_COLOR[s]} />
              <stop offset="1" stopColor={DARK[s]} />
            </radialGradient>
          ))}
          <radialGradient id="bt-ball" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#c9c2b4" />
          </radialGradient>
        </defs>

        {/* the wooden table */}
        <rect width={w} height={h} rx="30" fill="url(#bt-wood)" />
        <rect width={w} height={h} rx="30" fill="url(#bt-grain)" />
        <rect x="3" y="3" width={w - 6} height={h - 6} rx="27" fill="none" stroke="#d9a066" strokeOpacity="0.5" strokeWidth="3" />

        {/* the goals: pockets cut in the wood */}
        {([0, PITCH_W] as const).map((x) => {
          const out = x === 0 ? -56 : 56;
          const scorer: SideId = x === 0 ? "away" : "home";
          return (
            <g key={x}>
              <rect {...rect(x, GOAL_TOP, x + out, GOAL_BOTTOM)} fill="#20130a" />
              <rect {...rect(x, GOAL_TOP, x + out, GOAL_BOTTOM)} fill="url(#bt-net)" stroke="#f5efe2" strokeWidth="5" />
              {cheer === scorer && (
                <motion.rect {...rect(x, GOAL_TOP, x + out, GOAL_BOTTOM)} fill={SIDE_COLOR[scorer]} initial={{ opacity: 0 }} animate={{ opacity: [0, 0.75, 0.15, 0.75, 0.15, 0.6] }} transition={{ duration: 1.6 }} />
              )}
            </g>
          );
        })}

        {/* the felt */}
        <g>
          <rect {...rect(0, 0, PITCH_W, PITCH_H)} fill="#1f7a45" />
          {[0, 2, 4, 6, 8].map((i) => (
            <rect key={i} {...rect(i * 100, 0, (i + 1) * 100, PITCH_H)} fill="#fff" fillOpacity="0.045" />
          ))}
          <g fill="none" stroke="#e9f7ea" strokeOpacity="0.75" strokeWidth="3.5">
            <rect {...rect(0, 0, PITCH_W, PITCH_H)} />
            <polyline points={line([{ x: PITCH_W / 2, y: 0 }, { x: PITCH_W / 2, y: PITCH_H }])} />
            <circle cx={center.x} cy={center.y} r="84" />
            <rect {...rect(0, 140, 150, 500)} />
            <rect {...rect(PITCH_W - 150, 140, PITCH_W, 500)} />
          </g>
          <circle cx={center.x} cy={center.y} r="6" fill="#e9f7ea" fillOpacity="0.8" />
          <rect {...rect(0, 0, PITCH_W, PITCH_H)} fill="url(#bt-light)" />
          {/* the mouth of each goal is open */}
          {[0, PITCH_W].map((x) => (
            <polyline key={x} points={line([{ x, y: GOAL_TOP + 4 }, { x, y: GOAL_BOTTOM - 4 }])} stroke="#f5efe2" strokeWidth="5" strokeDasharray="9 7" />
          ))}
          {[0, PITCH_W].flatMap((x) =>
            [GOAL_TOP, GOAL_BOTTOM].map((y) => {
              const p = toPicture({ x, y }, look);
              return <circle key={`${x}-${y}`} cx={p.x} cy={p.y} r="7" fill="#fffaf0" stroke="#8d7b62" strokeWidth="1.5" />;
            })
          )}
        </g>

        {aim && <Aim look={look} table={table} button={aim.button} pull={aim.pull} full={aim.full} />}

        <g ref={pieces}>
          {/* the keepers: a block of wood in the color of the side */}
          {(["home", "away"] as const).map((s) => (
            <g key={s} data-botao-keeper={s}>
              <rect x={-KEEPER_R + 3} y={-KEEPER_R + 7} width={KEEPER_R * 2 - 4} height={KEEPER_R * 2 - 4} rx="17" fill="#000" fillOpacity="0.35" />
              <rect x={-KEEPER_R + 1} y={-KEEPER_R + 1} width={KEEPER_R * 2 - 2} height={KEEPER_R * 2 - 2} rx="17" fill="#e2c391" stroke="#6b4423" strokeWidth="2.5" />
              <rect x={-KEEPER_R + 8} y={-KEEPER_R + 8} width={KEEPER_R * 2 - 16} height={KEEPER_R * 2 - 16} rx="11" fill={`url(#bt-${s})`} stroke={DARK[s]} strokeWidth="1.5" />
              <text textAnchor="middle" y="8" fontSize="23" fontWeight="900" fill="#fff">1</text>
            </g>
          ))}

          {ALL.map((i) => {
            const s = sideOfButton(i);
            const mine = canFlick && s === side;
            return (
              <g key={i} data-botao-button={i} data-mine={s === side} className={mine ? "botao-mine" : undefined}>
                {/* a bigger circle to grab with the finger */}
                {mine && <circle r={BUTTON_R * 1.7} fill="transparent" />}
                {mine && !aim && <circle r={BUTTON_R + 6} fill="none" stroke="#fff27a" strokeWidth="4" className="botao-ready" />}
                {aim?.button === i && <circle r={BUTTON_R + 6} fill="none" stroke="#fff" strokeWidth="4" />}
                <ellipse cx="3" cy="5" rx={BUTTON_R} ry={BUTTON_R} fill="#000" fillOpacity="0.35" />
                <circle r={BUTTON_R} fill={`url(#bt-${s})`} stroke={DARK[s]} strokeWidth="2" />
                {/* rings left by the lathe */}
                <circle r={BUTTON_R - 5} fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="1.6" />
                <circle r={BUTTON_R - 9.5} fill="#fff8ec" stroke={DARK[s]} strokeWidth="1.6" />
                <text textAnchor="middle" y="7.5" fontSize="21" fontWeight="900" fill={DARK[s]}>{(i % PER_SIDE) + 2}</text>
              </g>
            );
          })}

          <g data-botao-ball="">
            <circle cx="2" cy="4" r={BALL_R} fill="#000" fillOpacity="0.4" />
            <circle r={BALL_R} fill="url(#bt-ball)" stroke="#4b463d" strokeWidth="1.4" />
            <circle r="3.6" fill="#3f3a33" />
          </g>
        </g>
      </svg>
    </div>
  );
}

/** The elastic behind the button and where it would go. */
function Aim({ look, table, button, pull, full }: { look: Look; table: Table; button: number; pull: Point; full: number }) {
  const from = table.buttons[button];
  const power = powerOf(pull, full);
  const v = flickFrom(pull, full);
  const here = toPicture(from, look);
  if (!v) return <circle cx={here.x} cy={here.y} r={BUTTON_R + 24} fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="3" strokeDasharray="7 7" data-botao-aim="0" />;
  const { to, hits } = aimLine(table, button, v);
  const end = toPicture(to, look);
  const d = Math.sqrt(pull.x * pull.x + pull.y * pull.y);
  const back = (BUTTON_R + 14 + power * 70) / d;
  const tail = toPicture({ x: from.x + pull.x * back, y: from.y + pull.y * back }, look);
  const color = heat(power);
  return (
    <g data-botao-aim={Math.round(power * 100)} data-hits={hits ?? ""} pointerEvents="none">
      <line x1={here.x} y1={here.y} x2={tail.x} y2={tail.y} stroke={color} strokeWidth="13" strokeLinecap="round" strokeOpacity="0.9" />
      <line x1={here.x} y1={here.y} x2={end.x} y2={end.y} stroke="#fff" strokeWidth="5" strokeDasharray="13 10" strokeLinecap="round" strokeOpacity="0.9" />
      <circle cx={end.x} cy={end.y} r={BUTTON_R} fill="#fff" fillOpacity="0.16" stroke={hits === "rival" ? "#ff8787" : hits === "ball" ? "#b2f2bb" : "#fff"} strokeWidth="4" />
      <text x={tail.x} y={tail.y + 8} textAnchor="middle" fontSize="24" fontWeight="900" fill="#fff" stroke="#000" strokeWidth="5" paintOrder="stroke">
        {Math.round(power * 100)}%
      </text>
    </g>
  );
}

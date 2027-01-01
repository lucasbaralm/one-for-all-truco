"use client";

import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { MinigolfePlayer, MinigolfeView } from "@/lib/minigolfe/engine";
import { TIMING, currentHole } from "@/lib/minigolfe/engine";
import { shortName } from "@/lib/minigolfe/feed";
import { type Aim, type Fit, aimFrom, fitHole, holeTransform, pullFor, toScreen } from "@/lib/minigolfe/fit";
import { type Film, filmOf, spotAt } from "@/lib/minigolfe/film";
import { BALL_R, MOVER_R, type Mover, type Point, backAndForth, direction, playPutt } from "@/lib/minigolfe/physics";
import { playerColor } from "@/lib/playerColors";
import { HoleArt } from "./HoleArt";
import { sfx } from "./sfx";

// The hole with everything that moves. One animation loop reads the hole's clock and puts each thing in its place: a ball
// that rolls is a film (the same physics as the server) looked up at that instant, so a reload in the middle of a putt, a
// slow frame or a hidden tab never get out of step.

/** My putt from the moment I let go until the server's answer: it starts to roll at once. */
export interface PendingPutt {
  hole: string;
  no: number;
  from: Point;
  vx: number;
  vy: number;
  at: number;
}
export type MomentKind = "cup" | "water";

interface FieldProps {
  view: MinigolfeView;
  me: string;
  clock: () => number;
  canPutt: boolean;
  pending: PendingPutt | null;
  onPutt: (aim: Aim) => void;
  onAim: (aim: Aim | null) => void;
  /** Somebody's ball fell in the cup or in the water, right now on this screen. */
  onMoment: (kind: MomentKind, playerId: string) => void;
}

const PINWHEEL = ["#ff6b6b", "#ffd93d", "#4d96ff", "#ff9f45"];

export function MoverArt({ mover }: { mover: Mover }) {
  if (mover.kind === "gate") {
    const { x, y } = mover.half;
    return (
      <g strokeLinecap="round">
        <line x1={4 - x} y1={7 - y} x2={4 + x} y2={7 + y} stroke="#2c5c16" strokeOpacity={0.4} strokeWidth={MOVER_R * 2} />
        <line x1={-x} y1={-y} x2={x} y2={y} stroke="#c92a2a" strokeWidth={MOVER_R * 2} />
        <line x1={-x} y1={-y} x2={x} y2={y} stroke="#fff4e0" strokeWidth={MOVER_R * 2 - 5} strokeDasharray="12 16" strokeLinecap="butt" />
      </g>
    );
  }
  const L = mover.arm;
  return (
    <g>
      {Array.from({ length: mover.arms }, (_, i) => (
        <g key={i} transform={`rotate(${(i * 360) / mover.arms})`}>
          <path d={`M0 0 L${L} ${-MOVER_R} L${L} ${MOVER_R} L${L * 0.5} ${L * 0.34} Z`} transform="translate(4 7)" fill="#2c5c16" opacity={0.3} />
          <path d={`M0 0 L${L * 0.95} 0 L${L * 0.5} ${L * 0.34} Z`} fill={PINWHEEL[i % 4]} opacity={0.55} />
          <line x2={L} stroke={PINWHEEL[i % 4]} strokeWidth={MOVER_R * 2} strokeLinecap="round" />
          <line x1={14} x2={L} stroke="#fff" strokeOpacity={0.6} strokeWidth={4} strokeLinecap="round" />
        </g>
      ))}
      <circle r={13} fill="#fff4e0" />
      <circle r={6} fill="#c92a2a" />
    </g>
  );
}

export const moverPlace = (m: Mover, ms: number) => {
  if (m.kind === "mill") {
    const d = direction(ms / m.turnMs);
    return `translate(${m.c.x} ${m.c.y}) rotate(${(Math.atan2(d.y, d.x) * 180) / Math.PI})`;
  }
  const { at } = backAndForth(ms, m.periodMs);
  return `translate(${m.from.x + (m.to.x - m.from.x) * at} ${m.from.y + (m.to.y - m.from.y) * at})`;
};

/** The dotted guide: the way of the ball until the first knock, never the whole putt. */
function guide(view: MinigolfeView, from: Point, aim: Aim, at: number): Point[] {
  const dots: Point[] = [];
  let going = true;
  let gone = 0;
  let last = from;
  playPutt(currentHole(view), from, aim.vx, aim.vy, at, (x, y, _ms, knock) => {
    if (!going) return;
    gone += Math.hypot(x - last.x, y - last.y);
    last = { x, y };
    if (gone > (dots.length + 1) * 26) dots.push(last);
    if (knock || gone > 60 + aim.power * 280) going = false;
  });
  return dots;
}

export function Field({ view, me, clock, canPutt, pending, onPutt, onAim, onMoment }: FieldProps) {
  const hole = currentHole(view);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const fit: Fit = fitHole(hole.w, hole.h, size.w, size.h);
  const [pull, setPull] = useState<{ aim: Aim; dots: Point[] } | null>(null);
  const aim = canPutt ? pull : null;
  const start = useRef<{ id: number; x: number; y: number; turn: string } | null>(null);
  const balls = useRef(new Map<string, SVGGElement>());
  const movers = useRef<(SVGGElement | null)[]>([]);
  const ripple = useRef<SVGGElement>(null);
  const mine = view.players.find((p) => p.id === me);
  /** Which putt a pull is for: if the hole changes with the finger still down, letting go does nothing. */
  const turn = `${view.gameNumber}/${view.hole}/${mine?.strokes}`;
  const put = useCallback((id: string, el: SVGGElement | null) => void (el ? balls.current.set(id, el) : balls.current.delete(id)), []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    measure();
    return () => watch.disconnect();
  }, []);

  // ── the loop ──
  const films = useRef(new Map<string, { key: string; film: Film; heard: number }>());
  const frame = useEffectEvent(() => {
    const now = clock() - view.startedAt;
    hole.movers?.forEach((m, i) => movers.current[i]?.setAttribute("transform", moverPlace(m, now)));
    let wet: { at: Point; age: number } | null = null;
    for (const p of view.players) {
      const el = balls.current.get(p.id);
      if (!el) continue;
      const roll = p.id === me && pending ? pending : p.strokes > 0 ? p.roll : null;
      let at: Point = p.ball;
      let hidden = p.done && !p.holed && !p.rolling;
      let drop = 1;
      if (p.holed && !p.rolling) hidden = true;
      if (roll) {
        // A putt that is new to this screen gets its film; one that was already over when I arrived stays quiet.
        const key = `${view.gameNumber}/${hole.id}/${roll.no}/${roll.at}/${roll.vx}/${roll.vy}`;
        let reel = films.current.get(p.id);
        if (reel?.key !== key) {
          const film = filmOf(hole, roll);
          // The server's version of a putt I am already watching: the sounds it made are not repeated.
          const same = reel?.key.startsWith(`${view.gameNumber}/${hole.id}/${roll.no}/`);
          reel = { key, film, heard: same ? reel!.heard : now - roll.at > film.ms + 400 ? Infinity : 0 };
          films.current.set(p.id, reel);
        }
        const { film } = reel;
        const t = now - roll.at;
        if (t < film.ms) {
          at = spotAt(film, t);
          hidden = false;
        } else if (p.rolling || roll === pending) at = film.end;
        if (t >= film.ms && film.how === "cup") {
          drop = Math.max(0, 1 - (t - film.ms) / 220);
          at = film.end;
          hidden = drop === 0;
        }
        if (film.how === "water" && t >= film.ms && t < film.ms + TIMING.WATER_MS) {
          hidden = true;
          wet = { at: film.end, age: (t - film.ms) / TIMING.WATER_MS };
        }
        if (reel.heard !== Infinity) {
          const from = reel.heard;
          if (p.id === me) for (const k of film.knocks) if (k.ms > from && k.ms <= t) sfx[k.kind]();
          reel.heard = Math.max(from, t);
          if (t >= film.ms) {
            reel.heard = Infinity;
            if (film.how !== "rest") onMoment(film.how, p.id);
          }
        }
      }
      const s = toScreen(fit, at);
      el.setAttribute("transform", `translate(${s.x} ${s.y}) scale(${drop})`);
      el.style.display = hidden ? "none" : "";
      el.dataset.x = String(Math.round(at.x * 100) / 100);
      el.dataset.y = String(Math.round(at.y * 100) / 100);
      el.toggleAttribute("data-home", Math.hypot(at.x - hole.tee.x, at.y - hole.tee.y) < 30);
    }
    const r = ripple.current;
    if (r) {
      r.style.display = wet ? "" : "none";
      if (wet) {
        const s = toScreen(fit, wet.at);
        r.setAttribute("transform", `translate(${s.x} ${s.y}) scale(${(0.4 + wet.age * 1.6) * fit.scale})`);
        r.style.opacity = String(1 - wet.age);
      }
    }
  });
  useEffect(() => {
    let id = 0;
    const loop = () => {
      frame();
      id = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, []);

  // ── the slingshot: it starts anywhere on the field, so the finger never covers the ball ──
  const stop = () => {
    start.current = null;
    setPull(null);
    onAim(null);
  };
  const pulled = (e: ReactPointerEvent) => aimFrom(fit, e.clientX - start.current!.x, e.clientY - start.current!.y);
  const cancel = useEffectEvent(stop);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && cancel();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const ballR = Math.max(5, BALL_R * fit.scale);
  const spot = mine && toScreen(fit, mine.ball);
  const cup = toScreen(fit, hole.cup);
  const full = pullFor(fit);
  const heat = aim ? `hsl(${120 - aim.aim.power * 120} 90% 55%)` : "#fff";

  return (
    <div
      ref={box}
      className={`golf-field ${canPutt ? "golf-live" : ""}`}
      data-golf-field=""
      data-hole={hole.id}
      data-turned={fit.turned ? "" : undefined}
      data-can-putt={canPutt ? "" : undefined}
      onPointerDown={(e) => {
        if (!canPutt || start.current || (e.pointerType === "mouse" && e.button !== 0)) return;
        start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, turn };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current?.id !== e.pointerId || !mine) return;
        if (!canPutt || start.current.turn !== turn) return stop();
        const next = pulled(e);
        setPull(next && { aim: next, dots: guide(view, mine.ball, next, clock() - view.startedAt) });
        onAim(next);
      }}
      onPointerUp={(e) => {
        if (start.current?.id !== e.pointerId) return;
        const next = start.current.turn === turn && canPutt ? pulled(e) : null;
        stop();
        if (next) onPutt(next);
      }}
      onPointerCancel={stop}
    >
      {size.w > 0 && (
        <div className="golf-paper" style={{ width: fit.width, height: fit.height }}>
          <svg className="absolute inset-0 h-full w-full rounded-[22px]" viewBox={fit.turned ? `0 0 ${hole.h} ${hole.w}` : `0 0 ${hole.w} ${hole.h}`} aria-hidden>
            <g transform={holeTransform(fit)}>
              <HoleArt hole={hole} />
              {hole.movers?.map((m, i) => (
                <g key={`${hole.id}-${i}`} ref={(el) => void (movers.current[i] = el)} data-golf-mover="">
                  <MoverArt mover={m} />
                </g>
              ))}
            </g>
          </svg>

          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${fit.width} ${fit.height}`} role="img" aria-label={`${hole.name}, par ${hole.par}`}>
            <g ref={ripple} style={{ display: "none" }} fill="none" stroke="#fff" strokeWidth={5}>
              <circle r={26} />
              <circle r={14} />
              <circle r={4} fill="#fff" />
            </g>

            {/* the flag always stands upright, whichever way the hole is turned */}
            <g transform={`translate(${cup.x} ${cup.y}) scale(${Math.max(0.55, fit.scale)})`} className="pointer-events-none">
              <line x2={0} y2={-74} stroke="#5b4636" strokeWidth={5} strokeLinecap="round" />
              <path className="golf-flag" d="M2 -74 L46 -60 L2 -44 Z" fill="#ef4444" />
            </g>

            {view.players.map((p) => (p.id === me ? null : <Ball key={p.id} player={p} color={playerColor(view.players, p.id)} r={ballR} put={put} />))}

            {aim && spot && (
              <g className="pointer-events-none">
                {/* the rubber band, and the way the ball will leave */}
                <line x1={spot.x} y1={spot.y} x2={spot.x - screenDir(fit, aim.aim).x * aim.aim.power * full * 0.6} y2={spot.y - screenDir(fit, aim.aim).y * aim.aim.power * full * 0.6} stroke={heat} strokeOpacity={0.55} strokeWidth={Math.max(4, ballR * 0.8)} strokeLinecap="round" />
                {aim.dots.map((d, i) => {
                  const s = toScreen(fit, d);
                  return <circle key={i} cx={s.x} cy={s.y} r={Math.max(2.2, 4.6 * fit.scale)} fill="#fff" stroke="#1f3d12" strokeOpacity={0.55} strokeWidth={1} opacity={1 - i / (aim.dots.length + 3)} />;
                })}
              </g>
            )}
            {mine && <Ball key={me} player={mine} color={playerColor(view.players, me)} r={ballR} put={put} mine ready={canPutt} />}
          </svg>

          {aim && spot && (
            <div className="golf-power" style={{ left: Math.max(34, Math.min(fit.width - 34, spot.x)), top: spot.y > 56 ? spot.y - ballR - 38 : spot.y + ballR + 14, background: heat }} data-golf-power={Math.round(aim.aim.power * 100)}>
              {Math.round(aim.aim.power * 100)}%
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Which way the ball leaves, on the screen. */
function screenDir(fit: Fit, aim: Aim): Point {
  const v = Math.hypot(aim.vx, aim.vy);
  return fit.turned ? { x: aim.vy / v, y: -aim.vx / v } : { x: aim.vx / v, y: aim.vy / v };
}

function Ball({ player, color, r, put, mine = false, ready = false }: { player: MinigolfePlayer; color: string; r: number; put: (id: string, el: SVGGElement | null) => void; mine?: boolean; ready?: boolean }) {
  return (
    <g
      ref={(el) => put(player.id, el)}
      className={mine ? "golf-ball" : "golf-ball golf-other"}
      data-golf-ball={player.id}
    >
      {mine && ready && <circle className="golf-ring" r={r * 1.9} fill="none" stroke="#fff" strokeWidth={Math.max(2, r * 0.25)} />}
      <circle cx={r * 0.25} cy={r * 0.45} r={r} fill="#1c3a10" opacity={0.4} />
      <circle r={r} fill={color} stroke="#fff" strokeWidth={Math.max(1.5, r * 0.2)} />
      <circle cx={-r * 0.3} cy={-r * 0.35} r={r * 0.25} fill="#fff" opacity={0.85} />
      {!mine && (
        <text className="golf-name" y={-r - 5} textAnchor="middle">
          {shortName(player)}
        </text>
      )}
    </g>
  );
}

"use client";

import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from "react";
import { RotateCcw, RotateCw } from "lucide-react";
import { POWER_MIN } from "@/lib/sinuca/aim";

// The bar beside the table: pull down for the force, let go to shoot, back to the top to give up. Above and below it, the
// little turns of the aim that a finger can't do.

/** Pulling this many pixels is all the force there is (less on a short bar). */
const FULL_PX = 260;
const NUDGE = 0.0035;
const REPEAT_MS = 45;

interface PowerBarProps {
  active: boolean;
  power: number;
  onPower: (power: number) => void;
  onShoot: (power: number) => void;
  /** Turns the aim this many radians. */
  onTurn: (angle: number) => void;
}

function Nudge({ by, active, onTurn, label }: { by: number; active: boolean; onTurn: (angle: number) => void; label: string }) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const latest = useRef(onTurn);
  useEffect(() => {
    latest.current = onTurn;
  });
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  // A disabled button may never hear the finger go up: out of time with it held down, the aim would turn forever.
  useEffect(() => {
    if (!active) stop();
  }, [active]);
  return (
    <button
      type="button"
      className="sinuca-nudge"
      disabled={!active}
      aria-label={label}
      title={label}
      onPointerDown={() => {
        stop();
        onTurn(by);
        // Held down: after a moment it keeps turning.
        const from = Date.now();
        timer.current = setInterval(() => {
          if (Date.now() - from > 320) latest.current(by * 2);
        }, REPEAT_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={(e) => {
        // From the keyboard (a pointer already turned it).
        if (e.detail === 0) onTurn(by);
      }}
    >
      {by < 0 ? <RotateCcw className="h-4 w-4" /> : <RotateCw className="h-4 w-4" />}
    </button>
  );
}

export function PowerBar({ active, power, onPower, onShoot, onTurn }: PowerBarProps) {
  const pull = useRef<{ id: number; y: number; full: number } | null>(null);
  // Out of time in the middle of a pull: the bar goes back up, and letting go later shoots nothing.
  useEffect(() => {
    if (active) return;
    pull.current = null;
    onPower(0);
  }, [active, onPower]);
  const of = (e: PointerEvent) => Math.max(0, Math.min(1, (e.clientY - pull.current!.y) / pull.current!.full));
  const end = (e: PointerEvent, shoots: boolean) => {
    if (pull.current?.id !== e.pointerId) return;
    const p = of(e);
    pull.current = null;
    onPower(0);
    if (shoots && active && p >= POWER_MIN) onShoot(p);
  };
  const key = (e: KeyboardEvent) => {
    if (!active) return;
    if (e.key === "ArrowDown") onPower(Math.min(1, power + 0.05));
    else if (e.key === "ArrowUp") onPower(Math.max(0, power - 0.05));
    else if (e.key === "Escape") onPower(0);
    else if ((e.key === "Enter" || e.key === " ") && power >= POWER_MIN) {
      onPower(0);
      onShoot(power);
    } else return;
    e.preventDefault();
  };
  const percent = Math.round(power * 100);
  const ready = power >= POWER_MIN;
  return (
    <div className={`sinuca-force ${active ? "is-active" : ""}`}>
      <Nudge by={-NUDGE} active={active} onTurn={onTurn} label="Girar a mira para a esquerda" />
      <div
        className="sinuca-bar"
        role="slider"
        tabIndex={active ? 0 : -1}
        aria-label="Força: puxe para baixo e solte"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-disabled={!active}
        data-sinuca-power={percent}
        onKeyDown={key}
        onPointerDown={(e) => {
          if (!active || pull.current || e.button !== 0) return;
          const box = e.currentTarget.getBoundingClientRect();
          pull.current = { id: e.pointerId, y: e.clientY, full: Math.min(FULL_PX, box.height * 0.8) };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (pull.current?.id === e.pointerId && active) onPower(of(e));
        }}
        onPointerUp={(e) => end(e, true)}
        onPointerCancel={(e) => end(e, false)}
      >
        <div className="sinuca-fill" style={{ height: `${percent}%` }} />
        <div className="sinuca-grip" style={{ top: `${percent * 0.86}%` }}>
          <span>{ready ? `${percent}%` : "⬇"}</span>
        </div>
        <p className="sinuca-word">{ready ? "SOLTE" : "PUXE"}</p>
      </div>
      <Nudge by={NUDGE} active={active} onTurn={onTurn} label="Girar a mira para a direita" />
    </div>
  );
}

"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Club, Diamond, Heart, Spade, WifiOff } from "lucide-react";
import { useServiceStatus } from "@/components/ServiceStatus";
import { ProfileHeader } from "@/components/lobby/ProfileHeader";
import { MatchHistory } from "@/components/lobby/MatchHistory";
import { RoomList } from "@/components/rooms/RoomList";
import { RabiscoArt } from "@/components/rabisco/RabiscoArt";
import { ConchavoArt } from "@/components/conchavo/ConchavoArt";
import { MemoriaArt } from "@/components/memoria/MemoriaArt";
import { DamasArt } from "@/components/damas/DamasArt";
import { MinasArt } from "@/components/minas/MinasArt";
import { VinteumArt } from "@/components/vinteum/VinteumArt";
import { BotaoArt } from "@/components/botao/BotaoArt";
import { SinucaArt } from "@/components/sinuca/SinucaArt";
import { MinigolfeArt } from "@/components/minigolfe/MinigolfeArt";
import { TriviaArt } from "@/components/trivia/TriviaArt";
import { LUDO_COLORS } from "@/components/ludo/colors";
import { GROUP_COLOR } from "@/lib/monopoly/editions";
import { pokemonArtwork } from "@/lib/cara/catalog";

// Initial menu after login: here the person decides which game to play.
// Each game has its own lobby (rooms, join by code, against bots).

function FodinhaArt() {
  const cards = [
    { rot: -16, x: -34, icon: <Spade className="h-7 w-7 text-zinc-900" />, label: "A" },
    { rot: 0, x: 0, icon: <Heart className="h-7 w-7 fill-red-500 text-red-500" />, label: "K" },
    { rot: 16, x: 34, icon: <Diamond className="h-7 w-7 fill-red-500 text-red-500" />, label: "7" },
  ];
  return (
    <div className="relative flex h-32 items-end justify-center">
      {cards.map((c, i) => (
        <motion.div
          key={i}
          className="absolute flex h-24 w-16 flex-col items-center justify-between rounded-lg border border-zinc-300 bg-white px-1 py-1.5 shadow-xl"
          style={{ x: c.x, rotate: c.rot, transformOrigin: "50% 120%" }}
          animate={{ rotate: [c.rot, c.rot + (i - 1) * 4, c.rot] }}
          transition={{ duration: 4 + i, repeat: Infinity, ease: "easeInOut" }}
        >
          <span className="self-start text-sm font-black text-zinc-800">{c.label}</span>
          {c.icon}
          <span className="self-end rotate-180 text-sm font-black text-zinc-800">{c.label}</span>
        </motion.div>
      ))}
      <Club className="absolute -right-1 top-1 h-8 w-8 text-white/20" />
    </div>
  );
}

function LudoArt() {
  const corner = (x: number, y: number, color: keyof typeof LUDO_COLORS) => (
    <g key={color}>
      <rect x={x} y={y} width="36" height="36" rx="5" fill={LUDO_COLORS[color].main} />
      <rect x={x + 7} y={y + 7} width="22" height="22" rx="4" fill="#fffdf6" />
      <circle cx={x + 18} cy={y + 18} r="6.5" fill={LUDO_COLORS[color].dark} />
    </g>
  );
  return (
    <div className="relative flex h-32 items-center justify-center">
      <motion.svg
        viewBox="0 0 100 100"
        className="h-28 w-28 drop-shadow-xl"
        animate={{ rotate: [0, 4, 0, -4, 0] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
      >
        <rect width="100" height="100" rx="8" fill="#fbf4e4" />
        {corner(0, 0, "red")}
        {corner(64, 0, "green")}
        {corner(64, 64, "blue")}
        {corner(0, 64, "yellow")}
        <polygon points="36,36 64,36 50,50" fill={LUDO_COLORS.green.main} />
        <polygon points="64,36 64,64 50,50" fill={LUDO_COLORS.blue.main} />
        <polygon points="36,64 64,64 50,50" fill={LUDO_COLORS.yellow.main} />
        <polygon points="36,36 36,64 50,50" fill={LUDO_COLORS.red.main} />
      </motion.svg>
      <motion.div
        className="absolute -right-0 -top-1 flex h-11 w-11 items-center justify-center rounded-xl border border-black/10 bg-white shadow-xl"
        animate={{ y: [0, -10, 0], rotate: [0, 18, -12, 0] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
      >
        <div className="grid h-7 w-7 grid-cols-3 grid-rows-3">
          {[0, 2, 4, 6, 8].map((i) => (
            <span key={i} className="m-auto h-1.5 w-1.5 rounded-full bg-zinc-800" style={{ gridArea: `${Math.floor(i / 3) + 1} / ${(i % 3) + 1}` }} />
          ))}
        </div>
      </motion.div>
    </div>
  );
}

function DobbleArt() {
  const circles = [
    { x: -38, y: 6, size: 64, emojis: ["🍎", "🐶", "⭐", "🔑"], rot: -14 },
    { x: 38, y: 14, size: 64, emojis: ["🐶", "🌵", "🎈", "🦊"], rot: 12 },
    { x: 0, y: -6, size: 74, emojis: ["🔑", "🌵", "🍎", "🐙", "🚀"], rot: 0 },
  ];
  return (
    <div className="relative flex h-32 items-center justify-center">
      {circles.map((c, i) => (
        <motion.div
          key={i}
          className="absolute grid place-items-center rounded-full border-2 border-white bg-white shadow-xl"
          style={{ width: c.size, height: c.size, x: c.x, y: c.y, rotate: c.rot, zIndex: i === 2 ? 2 : 1 }}
          animate={{ rotate: [c.rot, c.rot + (i % 2 ? -8 : 8), c.rot], y: [c.y, c.y - 4, c.y] }}
          transition={{ duration: 4 + i, repeat: Infinity, ease: "easeInOut" }}
        >
          <div className="grid grid-cols-3 place-items-center text-[0.8rem] leading-none">
            {c.emojis.map((e, k) => (
              <span key={k} style={{ transform: `rotate(${(k * 67) % 90 - 40}deg)` }}>{e}</span>
            ))}
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function UnoArt() {
  const cards = [
    { rot: -18, x: -34, bg: "#ef4444", label: "7" },
    { rot: 0, x: 0, bg: "#facc15", label: "+2" },
    { rot: 18, x: 34, bg: "#3b82f6", label: "⊘" },
  ];
  return (
    <div className="relative flex h-32 items-end justify-center">
      {cards.map((c, i) => (
        <motion.div
          key={i}
          className="absolute grid h-24 w-16 place-items-center rounded-lg border-[3px] border-white shadow-xl"
          style={{ x: c.x, rotate: c.rot, background: c.bg, transformOrigin: "50% 120%", zIndex: i === 1 ? 2 : 1 }}
          animate={{ rotate: [c.rot, c.rot + (i - 1) * 4, c.rot] }}
          transition={{ duration: 4 + i, repeat: Infinity, ease: "easeInOut" }}
        >
          <span className="grid h-14 w-10 place-items-center rounded-[50%] bg-white/95 text-2xl font-black [transform:rotate(-24deg)]" style={{ color: c.bg }}>
            <span className="[transform:rotate(24deg)]">{c.label}</span>
          </span>
        </motion.div>
      ))}
      <motion.div
        className="absolute -right-1 top-0 grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-red-600 text-[0.6rem] font-black italic text-yellow-300 shadow-xl"
        animate={{ scale: [1, 1.15, 1] }}
        transition={{ duration: 1.6, repeat: Infinity }}
      >
        UNO
      </motion.div>
    </div>
  );
}

function ForcaArt() {
  const letters = ["F", "O", "R", "C", "A"];
  return (
    <div className="relative flex h-32 flex-col items-center justify-center gap-2">
      <svg viewBox="0 0 100 70" className="h-20 w-28 drop-shadow-xl" fill="none" stroke="#e5e7eb" strokeWidth="4" strokeLinecap="round">
        <path d="M12 66h50M24 66V6h42v10" />
        <motion.g stroke="#fca5a5" animate={{ rotate: [-3, 3, -3] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }} style={{ transformOrigin: "66px 16px" }}>
          <circle cx="66" cy="24" r="8" />
          <path d="M66 32v18M66 38l-9 8M66 38l9 8M66 50l-8 12M66 50l8 12" />
        </motion.g>
      </svg>
      <div className="flex gap-1">
        {letters.map((l, i) => (
          <motion.span
            key={i}
            className="grid h-7 w-6 place-items-center rounded-md border-b-4 border-emerald-400 bg-white/90 text-sm font-black text-zinc-900"
            animate={{ y: [0, -3, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
          >
            {i === 2 ? "" : l}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

function MimicaArt() {
  return (
    <div className="relative flex h-32 items-center justify-center">
      <motion.svg viewBox="0 0 100 100" className="h-28 w-28 drop-shadow-xl" animate={{ rotate: 360 }} transition={{ duration: 8, repeat: Infinity, ease: "linear" }}>
        <circle cx="50" cy="50" r="46" fill="#18181b" />
        {[38, 30, 22].map((r) => (
          <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#3f3f46" strokeWidth="1" />
        ))}
        <circle cx="50" cy="50" r="15" fill="#ec4899" />
        <circle cx="50" cy="50" r="2.5" fill="#18181b" />
        <path d="M18 30 A38 38 0 0 1 40 14" stroke="rgba(255,255,255,.35)" fill="none" strokeWidth="2" strokeLinecap="round" />
      </motion.svg>
      <motion.span className="absolute -right-1 -top-1 text-3xl" animate={{ y: [0, -8, 0], rotate: [0, 12, -8, 0] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}>
        🎭
      </motion.span>
      <motion.span className="absolute left-2 top-3 text-2xl" animate={{ y: [0, -6, 0], opacity: [0.6, 1, 0.6] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}>
        🎵
      </motion.span>
    </div>
  );
}

/** A domino tile in SVG (upright): two halves with the pips on each side. */
function DominoTile({ top, bottom }: { top: number; bottom: number }) {
  // Pip positions in a 20×20 half (the same as a die; the 6 in two columns of 3).
  const PIPS: Record<number, [number, number][]> = {
    0: [],
    1: [[10, 10]],
    2: [[5, 5], [15, 15]],
    3: [[5, 5], [10, 10], [15, 15]],
    4: [[5, 5], [15, 5], [5, 15], [15, 15]],
    5: [[5, 5], [15, 5], [10, 10], [5, 15], [15, 15]],
    6: [[5, 4], [15, 4], [5, 10], [15, 10], [5, 16], [15, 16]],
  };
  return (
    <svg viewBox="0 0 24 46" className="h-24 w-12 drop-shadow-xl">
      <rect x="0.5" y="0.5" width="23" height="45" rx="4" fill="#fffaf0" stroke="#d6d3d1" />
      <line x1="4" y1="23" x2="20" y2="23" stroke="#a8a29e" strokeWidth="1" />
      <circle cx="12" cy="23" r="1.2" fill="#a8a29e" />
      {PIPS[top].map(([x, y], i) => (
        <circle key={`t${i}`} cx={x + 2} cy={y + 1.5} r="2" fill="#1c1917" />
      ))}
      {PIPS[bottom].map(([x, y], i) => (
        <circle key={`b${i}`} cx={x + 2} cy={y + 24.5} r="2" fill="#1c1917" />
      ))}
    </svg>
  );
}

function DominoArt() {
  const tiles = [
    { top: 6, bottom: 6, rot: -18, x: -38 },
    { top: 6, bottom: 3, rot: 0, x: 0 },
    { top: 3, bottom: 1, rot: 18, x: 38 },
  ];
  return (
    <div className="relative flex h-32 items-center justify-center">
      {tiles.map((t, i) => (
        <motion.div
          key={i}
          className="absolute"
          style={{ x: t.x, rotate: t.rot }}
          animate={{ y: [0, i === 1 ? -8 : -4, 0], rotate: [t.rot, t.rot + (i - 1) * 4, t.rot] }}
          transition={{ duration: 3 + i * 0.6, repeat: Infinity, ease: "easeInOut" }}
        >
          <DominoTile top={t.top} bottom={t.bottom} />
        </motion.div>
      ))}
    </div>
  );
}

function AdedonhaArt() {
  const rows = [
    ["Nome", "Marina"],
    ["Animal", "Macaco"],
    ["Fruta", "Manga"],
  ];
  return (
    <div className="relative flex h-32 items-center justify-center">
      <motion.div
        className="w-40 rounded-lg bg-[#fefce8] px-3 py-2 shadow-xl"
        style={{ rotate: -3, backgroundImage: "repeating-linear-gradient(transparent 0 19px, #bae6fd 19px 20px)" }}
        animate={{ rotate: [-3, -1, -3] }}
        transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
      >
        {rows.map(([label, value], i) => (
          <div key={label} className="flex h-5 items-end gap-1.5 text-[0.7rem] leading-none">
            <span className="font-bold text-zinc-500">{label}:</span>
            <motion.span
              className="font-black text-blue-800"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 1, 0] }}
              transition={{ duration: 4, times: [0, 0.15, 0.85, 1], repeat: Infinity, delay: i * 0.5 }}
            >
              {value}
            </motion.span>
          </div>
        ))}
      </motion.div>
      <motion.div
        className="absolute -left-1 top-0 grid h-11 w-11 place-items-center rounded-full border-4 border-white bg-cyan-500 text-2xl font-black text-white shadow-xl"
        animate={{ rotate: [0, 360] }}
        transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
      >
        M
      </motion.div>
      <motion.div
        className="absolute -right-1 bottom-1 rotate-12 rounded-md border-2 border-red-500 bg-red-500/10 px-1.5 text-lg font-black italic text-red-500"
        animate={{ scale: [1, 1.2, 1] }}
        transition={{ duration: 1.6, repeat: Infinity }}
      >
        STOP!
      </motion.div>
    </div>
  );
}

/** A mini board: frame of colored squares, the edition's token hopping and a die. */
function BoardArt({ edition }: { edition: "monopoly" | "banco" }) {
  const monopoly = edition === "monopoly";
  const paper = monopoly ? "#dcebd8" : "#f1f2cf";
  const felt = monopoly ? "#c9e3cd" : "#d7e8b4";
  const line = monopoly ? "#1f3b2b" : "#2b4a1f";
  const bands = [GROUP_COLOR.brown, GROUP_COLOR.sky, GROUP_COLOR.pink, GROUP_COLOR.orange, GROUP_COLOR.red, GROUP_COLOR.yellow, GROUP_COLOR.green, GROUP_COLOR.navy];
  return (
    <div className="relative flex h-32 items-center justify-center">
      <motion.svg viewBox="0 0 100 100" className="h-28 w-28 drop-shadow-xl" animate={{ rotate: [-4, 3, -4] }} transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}>
        <rect width="100" height="100" rx="6" fill={line} />
        <rect x="2" y="2" width="96" height="96" rx="4" fill={paper} />
        <rect x="22" y="22" width="56" height="56" fill={felt} stroke={line} strokeWidth="0.8" />
        {bands.map((c, i) => (
          <g key={i}>
            <rect x={22 + i * 7} y="2" width="7" height="20" fill={paper} stroke={line} strokeWidth="0.6" />
            <rect x={22 + i * 7} y="14" width="7" height="8" fill={c} stroke={line} strokeWidth="0.4" />
            <rect x={22 + i * 7} y="78" width="7" height="20" fill={paper} stroke={line} strokeWidth="0.6" />
            <rect x={22 + i * 7} y="78" width="7" height="8" fill={bands[(i + 3) % 8]} stroke={line} strokeWidth="0.4" />
          </g>
        ))}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <g key={i}>
            <rect x="2" y={22 + i * 7} width="20" height="7" fill={paper} stroke={line} strokeWidth="0.6" />
            <rect x="14" y={22 + i * 7} width="8" height="7" fill={bands[(i + 5) % 8]} stroke={line} strokeWidth="0.4" />
            <rect x="78" y={22 + i * 7} width="20" height="7" fill={paper} stroke={line} strokeWidth="0.6" />
            <rect x="78" y={22 + i * 7} width="8" height="7" fill={bands[(i + 1) % 8]} stroke={line} strokeWidth="0.4" />
          </g>
        ))}
        <text x="50" y="52" textAnchor="middle" fontSize={monopoly ? 9 : 8} fontWeight="900" fontStyle="italic" fill={monopoly ? "#d1242b" : "#0f7a3d"}>
          {monopoly ? "MONOPOLY" : "BANCO"}
        </text>
        <text x="50" y="62" textAnchor="middle" fontSize="6" fontWeight="800" fill={line}>
          {monopoly ? "$$$" : "IMOBILIÁRIO"}
        </text>
      </motion.svg>
      <motion.span className="absolute left-3 top-2 text-3xl drop-shadow-lg" animate={{ y: [0, -9, 0], rotate: [0, 12, -8, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}>
        {monopoly ? "🎩" : "🛵"}
      </motion.span>
      <motion.div
        className="absolute -right-1 bottom-0 flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 bg-white shadow-xl"
        animate={{ y: [0, -8, 0], rotate: [0, 16, -10, 0] }}
        transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
      >
        <div className="grid h-6 w-6 grid-cols-3 grid-rows-3">
          {[0, 2, 4, 6, 8].map((i) => (
            <span key={i} className="m-auto h-1.5 w-1.5 rounded-full bg-zinc-800" style={{ gridArea: `${Math.floor(i / 3) + 1} / ${(i % 3) + 1}` }} />
          ))}
        </div>
      </motion.div>
      <motion.span className="absolute -left-1 bottom-1 text-2xl" animate={{ scale: [1, 1.18, 1] }} transition={{ duration: 2.2, repeat: Infinity }}>
        {monopoly ? "🏨" : "🏠"}
      </motion.span>
    </div>
  );
}

/** Three character cards: a Pokémon face up, one flipped down and an anime one. */
function CaraArt() {
  const cards = [
    { rot: -14, x: -40, kind: "pokemon" as const },
    { rot: 0, x: 0, kind: "back" as const },
    { rot: 14, x: 40, kind: "anime" as const },
  ];
  return (
    <div className="relative flex h-32 items-center justify-center">
      {cards.map((c, i) => (
        <motion.div
          key={c.kind}
          className="absolute flex h-24 w-[4.6rem] flex-col overflow-hidden rounded-lg border-2 border-white bg-white shadow-xl"
          style={{ x: c.x, rotate: c.rot, zIndex: i === 1 ? 2 : 1 }}
          animate={c.kind === "back" ? { rotateY: [0, 180, 180, 0] } : { rotate: [c.rot, c.rot + (i - 1) * 4, c.rot] }}
          transition={c.kind === "back" ? { duration: 5, repeat: Infinity, times: [0, 0.2, 0.7, 0.9] } : { duration: 4 + i, repeat: Infinity, ease: "easeInOut" }}
        >
          {c.kind === "pokemon" && (
            <>
              <span className="grid flex-1 place-items-center bg-sky-100">
                {/* eslint-disable-next-line @next/next/no-img-element -- small pre-sized WebP from public/cara */}
                <img src={pokemonArtwork(25)} alt="" className="h-14 w-14 object-contain" />
              </span>
              <span className="bg-white py-0.5 text-center text-[0.6rem] font-black text-zinc-900">Pikachu</span>
            </>
          )}
          {c.kind === "back" && (
            <span className="grid flex-1 place-items-center text-3xl font-black text-white" style={{ background: "repeating-linear-gradient(45deg, #9f1239 0 6px, #be123c 6px 12px)" }}>
              ?
            </span>
          )}
          {c.kind === "anime" && (
            <>
              <span className="grid flex-1 place-items-center text-2xl font-black text-white" style={{ background: "linear-gradient(160deg, #8b5cf6, #18181b 85%)" }}>
                🧪
              </span>
              <span className="bg-white py-0.5 text-center text-[0.6rem] font-black text-zinc-900">Jinx</span>
            </>
          )}
        </motion.div>
      ))}
    </div>
  );
}

function GameCard({
  href,
  title,
  tagline,
  chips,
  accent,
  art,
  delay,
  offline,
  className = "",
}: {
  href: string;
  title: string;
  tagline: string;
  chips: string[];
  accent: string;
  art: React.ReactNode;
  delay: number;
  /** Reason the game doesn't connect right now (null = all good). The card stays clickable: the warning may be a false alarm. */
  offline?: string | null;
  /** Container classes (position in the grid). */
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      initial={{ y: 30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, delay }}
      whileHover={{ y: -6, scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
    >
      <Link
        href={href}
        className="group relative block overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/90 p-5 shadow-2xl backdrop-blur-xl transition-colors hover:border-white/30"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-30 transition-opacity group-hover:opacity-60"
          style={{ background: `radial-gradient(circle at 50% 0%, ${accent}, transparent 65%)` }}
        />
        <div className="relative">
          {offline && (
            <span className="absolute left-0 top-0 z-10 flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[0.65rem] font-black uppercase tracking-wide text-amber-200">
              <WifiOff className="h-3 w-3" /> {offline}
            </span>
          )}
          <div className={offline ? "opacity-50 grayscale transition-[filter,opacity]" : "transition-[filter,opacity]"}>{art}</div>
          <h2 className="mt-3 text-3xl font-black tracking-tight text-white">{title}</h2>
          <p className="mt-1 min-h-[2.5rem] text-sm text-zinc-400">{tagline}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <span key={c} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-zinc-300">
                {c}
              </span>
            ))}
          </div>
          <div className={`mt-4 flex items-center gap-1.5 text-sm font-bold ${offline ? "text-amber-200" : "text-white"}`}>
            {offline ? "Tentar mesmo assim" : "Jogar"} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

export default function GameMenu() {
  // The games depend on the game server and Supabase (who you are): if one goes down, none connects.
  const { party, supabase } = useServiceStatus();
  const offline = party === "down" ? "Servidor offline" : supabase === "down" ? "Supabase offline" : null;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 py-10">
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-5xl space-y-6"
      >
        <div className="space-y-3 text-center">
          <h1 className="text-3xl font-black text-white">ESCOLHA O JOGO</h1>
          <ProfileHeader />
        </div>

        <RoomList />

        {/* 6 columns: three cards per line */}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
          <GameCard
            href="/lobby/fodinha"
            title="Fodinha"
            tagline="Aposte quantas vazas você faz e não erre a conta. Cartas, blefe e muita resenha."
            chips={["Cartas", "Online", "Contra IAs"]}
            accent="#ef4444"
            art={<FodinhaArt />}
            delay={0.05}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/ludo"
            title="Ludo"
            tagline="Role o dado, capture os adversários e leve os 4 peões até em casa primeiro."
            chips={["2 a 4 jogadores", "Online", "Contra bots"]}
            accent="#3b82f6"
            art={<LudoArt />}
            delay={0.15}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/dobble"
            title="Dobble"
            tagline="Duas cartas, um símbolo igual. Seja o primeiro a achar, e não erre o clique!"
            chips={["2 a 8 jogadores", "Online", "Contra bots"]}
            accent="#6366f1"
            art={<DobbleArt />}
            delay={0.25}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/uno"
            title="Uno"
            tagline="Combine cor ou número, solte um +4 e não esqueça de gritar UNO, ou alguém te pega."
            chips={["2 a 8 jogadores", "Online", "Contra bots"]}
            accent="#ef4444"
            art={<UnoArt />}
            delay={0.35}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/forca"
            title="Forca"
            tagline="Um amigo escolhe a palavra, vocês chutam letras, e o boneco ganha rosto e chapéu a cada erro."
            chips={["2 a 4 jogadores", "Online", "Pra jogar em call"]}
            accent="#10b981"
            art={<ForcaArt />}
            delay={0.45}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/mimica"
            title="Mímica Love Songs"
            tagline="Faça a mímica de uma música da carta e a galera adivinha o título, com videochamada dentro do jogo."
            chips={["2 a 8 jogadores", "Online", "Videochamada"]}
            accent="#ec4899"
            art={<MimicaArt />}
            delay={0.55}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/monopoly"
            title="Monopoly"
            tagline="Compre ruas, construa casas e hotéis, dê lances nos leilões e leve os amigos à falência."
            chips={["2 a 6 jogadores", "Online", "Contra bots"]}
            accent="#d1242b"
            art={<BoardArt edition="monopoly" />}
            delay={0.65}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/banco"
            title="Banco Imobiliário"
            tagline="O clássico brasileiro: Leblon, Av. Paulista, companhias, Sorte ou Revés e cadeia."
            chips={["2 a 6 jogadores", "Online", "Contra bots"]}
            accent="#16a34a"
            art={<BoardArt edition="banco" />}
            delay={0.75}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/domino"
            title="Dominó"
            tagline="Encaixe as pedras nas pontas e bata primeiro: de carroça, lá-e-lô ou cruzada vale mais."
            chips={["2 a 4 jogadores", "Duplas", "Contra bots"]}
            accent="#d97706"
            art={<DominoArt />}
            delay={0.85}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/adedonha"
            title="Adedonha"
            tagline="Sorteia a letra, preencha nome, animal, fruta… e grite STOP antes de todo mundo. Resposta repetida vale metade."
            chips={["2 a 10 jogadores", "Online", "Stop"]}
            accent="#06b6d4"
            art={<AdedonhaArt />}
            delay={0.95}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/cara"
            title="Cara a Cara"
            tagline="Cada um tem um personagem secreto: pergunte, vire quem não combina e chute antes do outro. Pokémon, anime, JoJo, Hora de Aventura, Arcane ou X-Men."
            chips={["2 jogadores", "Online", "6 baralhos"]}
            accent="#e11d48"
            art={<CaraArt />}
            delay={1.05}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/rabisco"
            title="Rabisco"
            tagline="Desenhe a palavra secreta e corra pra adivinhar o desenho dos outros antes do tempo acabar."
            chips={["2 a 10 jogadores", "Online", "Desenho"]}
            accent="#ea580c"
            art={<RabiscoArt />}
            delay={1.15}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/conchavo"
            title="Conchavo"
            tagline="Blefe, duvide e derrube os aliados dos outros no Arraial do Cochicho. Quem mente melhor fica por último."
            chips={["2 a 6 jogadores", "Blefe", "Contra bots"]}
            accent="#b45309"
            art={<ConchavoArt />}
            delay={1.25}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/memoria"
            title="Memória"
            tagline="Vire duas cartas, ache os pares e não esqueça onde estava aquela. Quatro baralhos, até 48 cartas."
            chips={["2 a 6 jogadores", "Online", "Contra bots"]}
            accent="#0d9488"
            art={<MemoriaArt />}
            delay={1.35}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/damas"
            title="Damas"
            tagline="As regras brasileiras de sempre: captura obrigatória, lei da maioria e dama voadora."
            chips={["2 jogadores", "Online", "Contra bot"]}
            accent="#b4532a"
            art={<DamasArt />}
            delay={1.45}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/minas"
            title="Campo Minado"
            tagline="Todo mundo no mesmo campo ao mesmo tempo: quem limpar primeiro vence, quem pisar na mina espera."
            chips={["2 a 6 jogadores", "Corrida", "Contra bots"]}
            accent="#4d7c0f"
            art={<MinasArt />}
            delay={1.55}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/vinteum"
            title="Vinte e Um"
            tagline="Chegue perto de 21 sem estourar e vença a banca. Fichas de brincadeira: ganha quem juntar mais."
            chips={["2 a 6 jogadores", "Cartas", "Contra bots"]}
            accent="#047857"
            art={<VinteumArt />}
            delay={1.65}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/botao"
            title="Futebol de Botão"
            tagline="Puxe, mire e solte: petelecos com física de verdade, tabela na borda e gol de placa."
            chips={["2 jogadores", "Física", "Contra bot"]}
            accent="#15803d"
            art={<BotaoArt />}
            delay={1.75}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/sinuca"
            title="Sinuca"
            tagline="Lisas contra listradas, e a 8 por último. Mire, dose a força e cuidado pra não matar a branca."
            chips={["2 ou 4 jogadores", "Física", "Contra bots"]}
            accent="#0f766e"
            art={<SinucaArt />}
            delay={1.85}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/minigolfe"
            title="Minigolfe"
            tagline="Todo mundo taca ao mesmo tempo: desvie do moinho, fuja da água e feche o buraco com menos tacadas."
            chips={["2 a 8 jogadores", "Física", "Contra bots"]}
            accent="#65a30d"
            art={<MinigolfeArt />}
            delay={1.95}
            offline={offline}
            className="lg:col-span-2"
          />
          <GameCard
            href="/lobby/trivia"
            title="Trivia"
            tagline="Quatro alternativas e o tempo correndo: quem acerta mais rápido ganha mais pontos."
            chips={["2 a 10 jogadores", "Quiz", "Contra bots"]}
            accent="#7c3aed"
            art={<TriviaArt />}
            delay={2.05}
            offline={offline}
            className="lg:col-span-2"
          />
        </div>
      </motion.div>

      <MatchHistory limit={6} />
    </div>
  );
}

import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { manualClock } from "@/lib/testing/clock";
import { chooseBotAction } from "./bot";
import { DominoController } from "./controller";
import { BotLevel, DominoState, addBot, createLobby, currentPlayer, drawTiles, joinLobby, legalMoves, nextHand, passTurn, playTile, setTarget, startGame, toView } from "./engine";
import { TILE_COUNT, tileOf } from "./tiles";
import { allTiles, must } from "./testKit";

// Whole matches played at random (2, 3 and 4 players, the three bot levels) checking the
// invariants at every step. `ensure` instead of `expect` in the hot loops.

function ensure(cond: boolean, msg: () => string) {
  if (!cond) throw new Error(msg());
}

const LEVELS: BotLevel[] = ["easy", "medium", "hard"];

function lobbyOf(n: number, rng: () => number, target = 6): DominoState {
  let s = must(joinLobby(createLobby(), { id: "h", name: "H" })).state;
  for (let i = 1; i < n; i++) s = must(addBot(s, LEVELS[Math.floor(rng() * 3)])).state;
  return must(setTarget(s, target)).state;
}

/** Everything that can never break: the 28 tiles, the line, the turn, the boneyard with 4. */
function checkInvariants(s: DominoState, step: number) {
  const all = allTiles(s);
  ensure(all.length === TILE_COUNT, () => `passo ${step}: ${all.length} pedras (devia ser 28)`);
  ensure(new Set(all).size === TILE_COUNT, () => `passo ${step}: pedra repetida`);
  ensure(s.turn >= 0 && s.turn < s.players.length, () => `passo ${step}: vez fora da mesa`);
  if (s.players.length === 4) ensure(s.boneyard.length === 0, () => `passo ${step}: dorme com 4 jogadores`);
  for (let i = 0; i < s.chain.length; i++) {
    const p = s.chain[i];
    const t = tileOf(p.tile);
    ensure((p.left === t.a && p.right === t.b) || (p.left === t.b && p.right === t.a), () => `passo ${step}: pedra ${i} da linha com números errados`);
    if (i > 0) ensure(s.chain[i - 1].right === p.left, () => `passo ${step}: linha quebrada entre ${i - 1} e ${i}`);
  }
  ensure(s.chain.length === 0 || (s.start >= 0 && s.start < s.chain.length), () => `passo ${step}: primeira pedra fora da linha`);
  if (s.phase === "playing") ensure(s.players.every((p) => p.hand.length > 0), () => `passo ${step}: mão vazia com a mão rolando`);
}

/** Plays a match to the end with the bots' choices (for everyone, the "human" h too). */
function playOut(seed: number, n: number, target = 6) {
  const rng = mulberry32(seed);
  let s = must(startGame(lobbyOf(n, rng, target), rng)).state;
  let steps = 0;
  let hands = 1;
  let prevScores = [...s.scores];
  const finishes: string[] = [];
  while (s.phase !== "game_over") {
    steps++;
    ensure(steps < 20000, () => `seed ${seed}: a partida não terminou em 20000 passos`);
    if (s.phase === "hand_over") {
      const r = s.result!;
      finishes.push(r.kind === "batida" ? r.finish : `trancou:${r.side === null ? "empate" : r.side}`);
      ensure(r.kind === "batida" ? s.players.find((p) => p.id === r.playerId)!.hand.length === 0 : true, () => "bateu com pedra na mão");
      s = must(nextHand(s, rng)).state;
      if (s.phase === "playing") hands++;
    } else {
      const me = currentPlayer(s)!;
      const a = chooseBotAction(s, me.id, me.bot ?? LEVELS[Math.floor(rng() * 3)], rng);
      const r = a.type === "play" ? playTile(s, me.id, a.tile, a.side) : a.type === "draw" ? drawTiles(s, me.id) : passTurn(s, me.id);
      ensure(r.ok, () => `seed ${seed}: ação do bot recusada: ${JSON.stringify(a)} → ${JSON.stringify(r)}`);
      if (r.ok) s = r.state;
    }
    checkInvariants(s, steps);
    ensure(
      s.scores.every((x, i) => x >= (prevScores[i] ?? 0)),
      () => `seed ${seed}: placar desceu`
    );
    const gained = s.scores.reduce((a, b) => a + b, 0) - prevScores.reduce((a, b) => a + b, 0);
    ensure(gained >= 0 && gained <= 4, () => `seed ${seed}: ${gained} pontos de uma vez`);
    prevScores = [...s.scores];
  }
  return { final: s, steps, hands, finishes };
}

describe("partidas inteiras ao acaso", () => {
  it("90 partidas (2, 3 e 4 jogadores): sempre terminam, com as 28 pedras e a linha certas a cada passo e toda ação aceita", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 90; seed++) {
      const n = 2 + (seed % 3);
      const target = [3, 6, 10][seed % 3];
      const { final, finishes } = playOut(seed, n, target);
      finishes.forEach((f) => kinds.add(f.split(":")[0]));
      ensure(final.winnerSide !== null && final.scores[final.winnerSide] >= target, () => `seed ${seed}: venceu sem chegar no alvo`);
      ensure(final.scores.filter((x) => x >= target).length === 1, () => `seed ${seed}: dois lados no alvo`);
      ensure(final.standings!.length === n, () => `seed ${seed}: classificação incompleta`);
      ensure(final.standings![0].sidePoints === final.scores[final.winnerSide!], () => `seed ${seed}: o primeiro da classificação não é o vencedor`);
      const totalPoints = final.standings!.reduce((a, x) => a + x.points, 0);
      ensure(totalPoints === final.scores.reduce((a, b) => a + b, 0), () => `seed ${seed}: pontos dos jogadores não fecham com o placar`);
    }
    // every kind of hand end shows up in a few dozen matches
    for (const k of ["simple", "carroca", "laelo", "cruzada", "trancou"]) expect(kinds).toContain(k);
  });

  it("mesma semente, mesma partida; sementes diferentes, partidas diferentes", () => {
    const a = playOut(7, 4);
    const b = playOut(7, 4);
    expect(b.final.scores).toEqual(a.final.scores);
    expect(b.final.chain).toEqual(a.final.chain);
    expect(b.finishes).toEqual(a.finishes);
    const c = playOut(8, 4);
    expect(JSON.stringify(c.finishes) + JSON.stringify(c.final.chain)).not.toEqual(JSON.stringify(a.finishes) + JSON.stringify(a.final.chain));
  });

  it("a visão de CADA jogador, em TODOS os passos, nunca traz a mão de outro até a revelação do fim da mão", () => {
    for (const n of [2, 3, 4]) {
      const rng = mulberry32(40 + n);
      let s = must(startGame(lobbyOf(n, rng), rng)).state;
      let reveals = 0;
      for (let step = 0; step < 600 && s.phase !== "game_over"; step++) {
        for (const viewer of s.players) {
          const v = toView(s, viewer.id);
          ensure(JSON.stringify(v.hand) === JSON.stringify(viewer.hand), () => "a visão não tem a mão do próprio jogador");
          ensure(v.players.every((p) => !("hand" in p)), () => "a visão tem a mão de alguém na lista de jogadores");
          ensure(typeof v.boneyard === "number" && v.boneyard === s.boneyard.length, () => "o dorme saiu do servidor");
          ensure(v.legal.every((m) => v.hand.includes(m.tile)), () => "jogada com pedra que não está na mão");
          // every tile number the viewer can see: own hand, the line, the events
          const visible = new Set<number>([...v.hand, ...v.chain.map((p) => p.tile), ...v.events.flatMap((e) => (e.t === "play" ? [e.tile] : []))]);
          if (s.phase === "playing") {
            ensure(v.revealed === null, () => "mãos reveladas no meio da mão");
            for (const other of s.players) {
              if (other.id === viewer.id) continue;
              ensure(other.hand.every((t) => !visible.has(t)), () => `${viewer.id} vê pedra da mão de ${other.id}`);
              ensure(v.players.find((p) => p.id === other.id)!.tiles === other.hand.length, () => "contagem de pedras errada");
            }
            for (const t of s.boneyard) ensure(!visible.has(t), () => "pedra do dorme visível");
            ensure(!JSON.stringify(v).includes('"boneyard":['), () => "lista do dorme na visão");
          } else if (s.phase === "hand_over") {
            reveals++;
            ensure(JSON.stringify(v.revealed![viewer.id]) === JSON.stringify(viewer.hand), () => "revelação errada");
          }
        }
        if (s.phase === "hand_over") {
          s = must(nextHand(s, rng)).state;
          continue;
        }
        const me = currentPlayer(s)!;
        const a = chooseBotAction(s, me.id, "hard", rng);
        const r = a.type === "play" ? playTile(s, me.id, a.tile, a.side) : a.type === "draw" ? drawTiles(s, me.id) : passTurn(s, me.id);
        s = must(r).state;
      }
      expect(reveals).toBeGreaterThan(0);
    }
  });

  it("quem não tem jogada nunca recebe jogada legal; quem tem, nunca é obrigado a comprar", () => {
    const rng = mulberry32(99);
    let s = must(startGame(lobbyOf(2, rng), rng)).state;
    for (let step = 0; step < 400 && s.phase !== "game_over"; step++) {
      if (s.phase === "hand_over") {
        s = must(nextHand(s, rng)).state;
        continue;
      }
      const me = currentPlayer(s)!;
      const moves = legalMoves(s, me.id);
      if (moves.length > 0) ensure(!drawTiles(s, me.id).ok && !passTurn(s, me.id).ok, () => "comprou ou passou tendo jogada");
      else ensure(!playTile(s, me.id, me.hand[0]).ok, () => "jogou sem ter jogada");
      const a = chooseBotAction(s, me.id, "medium", rng);
      s = must(a.type === "play" ? playTile(s, me.id, a.tile, a.side) : a.type === "draw" ? drawTiles(s, me.id) : passTurn(s, me.id)).state;
    }
  });
});

describe("pelo controlador, com o relógio manual", () => {
  it("24 partidas completas só de bots (nenhum humano conectado) terminam, com 2, 3 e 4 jogadores", () => {
    for (let seed = 1; seed <= 24; seed++) {
      const clock = manualClock();
      const ctl = new DominoController(createLobby(), { rng: mulberry32(seed), setTimer: clock.setTimer, clearTimer: clock.clearTimer });
      ctl.dispatch("h", { type: "join", name: "H" });
      const bots = 1 + (seed % 3);
      for (let i = 0; i < bots; i++) ctl.dispatch("h", { type: "add_bot", level: LEVELS[i % 3] });
      ctl.dispatch("h", { type: "set_target", target: 3 });
      ctl.dispatch("h", { type: "start" });
      ctl.setConnected("h", false);
      ensure(clock.runAll(200_000), () => `seed ${seed}: o relógio estourou o limite de passos`);
      ensure(ctl.state.phase === "game_over" && ctl.state.winnerSide !== null, () => `seed ${seed}: não terminou`);
      checkInvariants(ctl.state, seed);
    }
  });
});

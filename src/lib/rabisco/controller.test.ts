import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { WORDS } from "./catalog";
import { RabiscoController } from "./controller";
import type { RabiscoState } from "./engine";
import type { InkOp } from "./ink";
import type { RabiscoClientMessage } from "./protocol";
import { TIMING } from "./timing";

function room(people = ["ana", "bia", "caio"], opts: { speed?: number } = {}) {
  const clock = manualClock();
  const inks: [number, InkOp][] = [];
  const kicked: string[] = [];
  let changes = 0;
  const c = new RabiscoController(undefined, {
    rng: mulberry32(3), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, ...opts,
    onChange: () => void changes++, onInk: (turn, op) => inks.push([turn, op]), onKick: (id) => kicked.push(id),
  });
  const say = (id: string, m: RabiscoClientMessage) => {
    const r = c.dispatch(id, m);
    return r.ok ? "ok" : r.error;
  };
  for (const p of people) say(p, { type: "join", name: p });
  return { c, clock, say, inks, kicked, changes: () => changes, s: (): RabiscoState => c.state };
}
const word = (s: RabiscoState) => WORDS[s.turn!.wordId!].text;
const down: InkOp = { k: "down", c: 1, s: 0, p: [1, 1] };

function drawing(opts?: { speed?: number }) {
  const r = room(undefined, opts);
  r.say("ana", { type: "start" });
  r.say("ana", { type: "pick", wordId: r.s().turn!.card[2] });
  return r;
}

describe("permissões", () => {
  it("só o host configura, expulsa e começa", () => {
    const r = room();
    for (const m of [{ type: "start" }, { type: "set_rounds", rounds: 3 }, { type: "set_seconds", seconds: 60 }, { type: "kick", playerId: "ana" }] as RabiscoClientMessage[]) expect(r.say("bia", m)).toBe("not_host");
    expect([r.say("ana", { type: "kick", playerId: "caio" }), r.kicked]).toEqual(["ok", ["caio"]]);
    expect(r.say("ana", { type: "kick", playerId: "ana" })).toBe("not_in_room");
    expect(r.say("ana", { type: "rematch" })).toBe("not_game_over");
    expect(r.say("ana", { type: "xis" } as never)).toBe("unknown_message");
  });
  it("mensagens malfeitas não derrubam a sala", () => {
    const r = drawing();
    expect(r.say("bia", { type: "guess", text: 5 } as never)).toBe("bad_guess");
    expect(r.say("ana", { type: "ink", turn: 1, op: null } as never)).toBe("ink_refused");
    const q = room();
    q.say("ana", { type: "start" });
    expect(q.say("ana", { type: "pick", wordId: "a" } as never)).toBe("bad_word");
  });
});

describe("o tempo", () => {
  it("quem não escolhe fica com a fácil; as letras abrem; o tempo acaba; vem o próximo", () => {
    const r = room();
    r.say("ana", { type: "start" });
    r.clock.advance(TIMING.PICK_MS - 1);
    expect(r.s().phase).toBe("picking");
    r.clock.advance(1);
    expect([r.s().phase, WORDS[r.s().turn!.wordId!].level]).toEqual(["drawing", "easy"]);
    r.clock.advance(r.s().seconds * 1000);
    expect([r.s().phase, r.s().turn!.reason]).toEqual(["turn_end", "time"]);
    r.clock.advance(TIMING.TURN_END_MS);
    expect([r.s().phase, r.s().turn!.drawerId]).toEqual(["picking", "bia"]);
  });
  it("as dicas saem na hora marcada", () => {
    const r = drawing();
    const [first] = r.s().turn!.hintsAt;
    r.clock.advance(first - 1);
    expect(r.s().turn!.open).toHaveLength(0);
    r.clock.advance(1);
    expect(r.s().turn!.open).toHaveLength(1);
  });
  it("com speed 4 tudo corre 4 vezes mais rápido", () => {
    const r = drawing({ speed: 4 });
    r.clock.advance((r.s().seconds * 1000) / 4);
    expect(r.s().phase).toBe("turn_end");
  });
  it("depois do primeiro acerto, os outros têm pouco tempo", () => {
    const r = drawing();
    r.clock.advance(1000);
    r.say("bia", { type: "guess", text: word(r.s()) });
    r.clock.advance(TIMING.RUSH_MS);
    expect(r.s().phase).toBe("turn_end");
  });
});

describe("quem cai", () => {
  it("quem desenha tem um tempinho pra voltar; senão o desenho é pulado", () => {
    const r = drawing();
    r.c.setConnected("ana", false);
    r.clock.advance(TIMING.DISCONNECTED_MS - 1);
    r.c.setConnected("ana", true);
    r.clock.advance(TIMING.DISCONNECTED_MS);
    expect(r.s().phase).toBe("drawing");
    r.c.setConnected("ana", false);
    r.clock.advance(TIMING.DISCONNECTED_MS);
    expect([r.s().phase, r.s().turn!.reason]).toEqual(["turn_end", "away"]);
  });
  it("se só faltava quem caiu acertar, o desenho termina na hora", () => {
    const r = drawing();
    r.say("bia", { type: "guess", text: word(r.s()) });
    r.c.leave("caio");
    r.clock.advance(0);
    expect([r.s().phase, r.s().turn!.reason]).toEqual(["turn_end", "all"]);
  });
  it("sala pausada não anda, e na volta o relógio recomeça", () => {
    const r = drawing();
    r.c.setPaused(true);
    expect(r.clock.pending()).toBe(0);
    r.clock.advance(999_999);
    r.c.setPaused(false);
    expect([r.s().phase, r.s().deadline]).toEqual(["drawing", r.clock.now() + r.s().seconds * 1000]);
  });
  it("partida acabada e sala vazia: quem chega recomeça na sala", () => {
    const r = room(["ana", "bia"]);
    r.say("ana", { type: "set_rounds", rounds: 1 });
    r.say("ana", { type: "start" });
    r.clock.runAll();
    expect(r.s().phase).toBe("game_over");
    r.c.leave("ana");
    r.c.leave("bia");
    expect(r.say("duda", { type: "join", name: "duda" })).toBe("ok");
    expect([r.s().phase, r.s().hostId]).toEqual(["lobby", "duda"]);
  });
});

describe("a caneta", () => {
  it("passa pelo onInk sem mexer no estado", () => {
    const r = drawing();
    const before = r.changes();
    expect(r.say("ana", { type: "ink", turn: 1, op: down })).toBe("ok");
    expect([r.changes(), r.inks, r.c.shapes.length]).toEqual([before, [[1, down]], 1]);
  });
  it("só quem desenha, só durante o desenho, e a folha limpa a cada vez", () => {
    const r = drawing();
    expect(r.say("bia", { type: "ink", turn: 1, op: down })).toBe("not_drawer");
    r.say("ana", { type: "ink", turn: 1, op: down });
    r.say("ana", { type: "give_up" });
    // Late: not an error, just ignored. The drawing stays while the word is on screen.
    expect(r.say("ana", { type: "ink", turn: 1, op: down })).toBe("ok");
    expect(r.c.shapes).toHaveLength(1);
    r.clock.advance(TIMING.TURN_END_MS);
    expect(r.c.shapes).toEqual([]);
  });
});

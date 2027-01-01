import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GAMES, GAME_IDS, type Game } from "../src/lib/games";
import type { RoomEntry } from "../src/lib/rooms";
import AdedonhaRoom from "./adedonha";
import BotaoRoom from "./botao";
import CaraRoom from "./cara";
import ConchavoRoom from "./conchavo";
import DamasRoom from "./damas";
import DobbleRoom from "./dobble";
import DominoRoom from "./domino";
import ForcaRoom from "./forca";
import LudoRoom from "./ludo";
import MemoriaRoom from "./memoria";
import MimicaRoom from "./mimica";
import MinasRoom from "./minas";
import MinigolfeRoom from "./minigolfe";
import { BancoRoom, MonopolyRoom } from "./monopoly";
import { HEARTBEAT_MS, MOVED_TTL_MS, travelGroup } from "./room-link";
import type { RoomFactory, RoomPort } from "./room-types";
import FodinhaRoom from "./server";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";
import RabiscoRoom from "./rabisco";
import SinucaRoom from "./sinuca";
import TriviaRoom from "./trivia";
import UnoRoom from "./uno";
import VinteumRoom from "./vinteum";

// Changing game and the live room list, with the REAL room of every game on both ends: a tiny "Worker" here creates the
// rooms by game and code, like worker/adapter.ts does with Durable Objects.

const ROOMS: Record<Game, RoomFactory> = {
  fodinha: FodinhaRoom,
  ludo: LudoRoom,
  dobble: DobbleRoom,
  uno: UnoRoom,
  forca: ForcaRoom,
  mimica: MimicaRoom,
  monopoly: MonopolyRoom,
  banco: BancoRoom,
  domino: DominoRoom,
  adedonha: AdedonhaRoom,
  cara: CaraRoom,
  rabisco: RabiscoRoom,
  conchavo: ConchavoRoom,
  memoria: MemoriaRoom,
  damas: DamasRoom,
  minas: MinasRoom,
  vinteum: VinteumRoom,
  botao: BotaoRoom,
  sinuca: SinucaRoom,
  minigolfe: MinigolfeRoom,
  trivia: TriviaRoom,
};

type Harness = ReturnType<typeof makeHarness>;

function world() {
  const rooms = new Map<string, Harness>();
  const sendGroup: RoomPort["sendGroup"] = async (game, code, group) => (await room(game, code)).server.receiveGroup!(group);
  const room = async (game: Game, code = "ABCD") => {
    const key = `${game}:${code}`;
    if (!rooms.has(key)) {
      const h = makeHarness(ROOMS[game], { game, id: code, sendGroup });
      rooms.set(key, h);
      await h.server.onStart?.();
    }
    return rooms.get(key)!;
  };
  const enter = async (h: Harness, ...names: string[]) => {
    const conns: FakeConn[] = [];
    for (const n of names) {
      const c = await h.connect(n);
      await h.say(c, { type: "join", name: n, avatarUrl: `http://fotos/${n}.png` });
      conns.push(c);
    }
    return conns;
  };
  return { rooms, room, enter };
}

/** Host and seats as the people in the room see them, whatever the game. */
function seen(c: FakeConn) {
  const lobby = c.last<{ lobby: { hostId: string | null; players: { id: string; connected: boolean }[] } }>("lobby")?.lobby;
  const state = c.last<{ state: { hostId: string | null; phase: string; players: { id: string; connected: boolean }[] } }>("state")?.state;
  const s = lobby ?? state!;
  return { host: s.hostId, ids: s.players.map((p) => p.id), here: s.players.filter((p) => p.connected).map((p) => p.id) };
}
const moved = (c: FakeConn) => c.last<{ type: string; game: Game; room: string; by: string }>("moved");
const failure = (c: FakeConn) => c.last<{ error: string }>("move_failed")?.error;

beforeEach(() => {
  vi.useFakeTimers();
  stubSupabase([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("trocar de jogo: de qualquer jogo pra qualquer outro", () => {
  for (const from of GAME_IDS) {
    it(`de ${GAMES[from].label}: o grupo chega inteiro, com o mesmo host e o mesmo código`, async () => {
      for (const to of GAME_IDS.filter((g) => g !== from)) {
        const w = world();
        const old = await w.room(from);
        const [ana, bia] = await w.enter(old, "Ana", "Bia");
        await old.say(ana, { type: "change_game", game: to });
        for (const c of [ana, bia]) expect(moved(c)).toEqual({ type: "moved", game: to, room: "ABCD", by: "Ana" });

        // Bia arrives first and still isn't the host: the seats were kept, in order
        const next = await w.room(to);
        const [bia2] = await w.enter(next, "Bia");
        expect([to, seen(bia2)]).toEqual([to, { host: "Ana", ids: ["Ana", "Bia"], here: ["Bia"] }]);
        await w.enter(next, "Ana");
        expect(seen(bia2).here).toEqual(["Ana", "Bia"]);
      }
    });
  }
});

describe("trocar de jogo: regras", () => {
  it("só o host troca; jogo que não existe, o mesmo jogo e nada são recusados (só pra quem pediu)", async () => {
    const w = world();
    const h = await w.room("ludo");
    const [ana, bia, zeca] = [...(await w.enter(h, "Ana", "Bia")), await h.connect("Zeca")];
    await h.say(bia, { type: "change_game", game: "uno" });
    await h.say(zeca, { type: "change_game", game: "uno" });
    expect([failure(bia), failure(zeca)]).toEqual(["not_host", "not_host"]);
    for (const [game, error] of [["xadrez", "unknown_game"], [undefined, "unknown_game"], ["toString", "unknown_game"], ["ludo", "same_game"]] as const) {
      await h.say(ana, { type: "change_game", game });
      expect(failure(ana)).toBe(error);
    }
    expect(h.sentGroups).toEqual([]);
    expect(moved(ana)).toBeUndefined();
    expect(bia.sent.filter((m) => m.type === "move_failed")).toHaveLength(1);
  });

  it("o host vai na frente e só cabe quem o jogo novo aceita; o resto chega como espectador", async () => {
    const players = ["Bia", "Caio", "Ana"].map((id) => ({ id, avatarUrl: null }));
    expect(travelGroup("Ana", players, "cara").players.map((p) => p.id)).toEqual(["Ana", "Bia"]);
    expect(travelGroup("Ana", players, "fodinha").players.map((p) => p.id)).toEqual(["Ana", "Bia", "Caio"]);

    const w = world();
    const old = await w.room("uno");
    const [ana, , caio] = await w.enter(old, "Ana", "Bia", "Caio");
    await old.say(ana, { type: "change_game", game: "cara" });
    expect(moved(caio)).toMatchObject({ game: "cara" });
    const next = await w.room("cara");
    const [caio2] = await w.enter(next, "Caio"); // even arriving first, the seats are taken
    expect(seen(caio2).ids).toEqual(["Ana", "Bia"]);
    expect(caio2.last<{ error: string }>("error")?.error).toBe("room_full");
  });

  it("leva quem só assistia e quem estava recarregando a página; robôs ficam", async () => {
    const w = world();
    const old = await w.room("ludo");
    const [ana, bia] = await w.enter(old, "Ana", "Bia");
    await old.say(ana, { type: "add_bot", level: "easy" });
    const zeca = await old.connect("Zeca");
    old.drop(bia);
    await old.say(ana, { type: "change_game", game: "dobble" });
    expect(old.sentGroups[0].group.players).toEqual([
      { id: "Ana", avatarUrl: "http://fotos/Ana.png" },
      { id: "Bia", avatarUrl: "http://fotos/Bia.png" },
    ]);
    expect(moved(zeca)).toMatchObject({ game: "dobble" });
    const back = await old.connect("Bia"); // finished reloading, on the old address
    expect(back.sent).toEqual([{ type: "moved", game: "dobble", room: "ABCD", by: "Ana" }]);
  });

  it("no meio da partida: vai todo mundo que está conectado, e a partida antiga acaba ali", async () => {
    const w = world();
    const old = await w.room("uno");
    const [ana, bia, caio] = await w.enter(old, "Ana", "Bia", "Caio");
    await old.say(ana, { type: "start" });
    expect(old.published.at(-1)).toMatchObject({ phase: "playing" });
    old.drop(caio);
    await old.say(ana, { type: "change_game", game: "forca" });
    expect(old.sentGroups[0].group.players.map((p) => p.id)).toEqual(["Ana", "Bia"]);
    const before = bia.sent.length;
    await vi.advanceTimersByTimeAsync(120_000); // no bot nor timer keeps playing the old match
    await old.say(bia, { type: "draw" });
    expect(bia.sent.slice(before).map((m) => m.type)).toEqual(["moved"]);
    expect(old.store.get("state")).toBeNull();
  });

  it("Fodinha: a vaza que estava sendo mostrada não ressuscita a partida depois da troca", async () => {
    const w = world();
    const old = await w.room("fodinha");
    const [ana, bia] = await w.enter(old, "Ana", "Bia");
    await old.say(ana, { type: "start" });
    await old.say(ana, { type: "change_game", game: "ludo" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(old.store.get("state")).toBeNull();
    expect(moved(bia)).toMatchObject({ game: "ludo" });
  });

  it("código em uso no outro jogo: tenta outro, e quem estava lá não é incomodado", async () => {
    const w = world();
    const busy = await w.room("uno");
    const [zeca] = await w.enter(busy, "Zeca");
    const old = await w.room("ludo");
    const [ana] = await w.enter(old, "Ana");
    await old.say(ana, { type: "change_game", game: "uno" });
    expect(moved(ana)!.room).toMatch(/^[A-Z]{4}$/);
    expect(moved(ana)!.room).not.toBe("ABCD");
    expect(seen(zeca).ids).toEqual(["Zeca"]);
  });

  it("uma partida parada (todo mundo caiu) também conta como sala em uso", async () => {
    const w = world();
    const paused = await w.room("uno");
    const conns = await w.enter(paused, "Zeca", "Yara");
    await paused.say(conns[0], { type: "start" });
    conns.forEach((c) => paused.drop(c));
    expect(await paused.server.receiveGroup!({ players: [{ id: "Ana", avatarUrl: null }] })).toBe(false);
  });

  it("sem nenhuma sala livre (ou com o outro servidor fora do ar), avisa o host e a sala continua", async () => {
    for (const sendGroup of [async () => false, async () => { throw new Error("down"); }]) {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const h = makeHarness(LudoRoom, { sendGroup });
      const w = world();
      const [ana, bia] = await w.enter(h, "Ana", "Bia");
      await h.say(ana, { type: "change_game", game: "uno" });
      expect(failure(ana)).toBe("no_room");
      expect(moved(bia)).toBeUndefined();
      await h.say(ana, { type: "start" });
      expect(bia.last<{ state: { phase: string } }>("state")!.state.phase).not.toBe("lobby");
    }
  });

  it("dois cliques seguidos: uma troca só", async () => {
    let accept: (ok: boolean) => void = () => {};
    const h = makeHarness(LudoRoom, { sendGroup: () => new Promise((r) => (accept = r)) });
    const [ana] = await world().enter(h, "Ana");
    const first = h.say(ana, { type: "change_game", game: "uno" });
    await h.say(ana, { type: "change_game", game: "dobble" });
    expect(failure(ana)).toBe("already_moving");
    accept(true);
    await first;
    expect(h.sentGroups.map((g) => g.game)).toEqual(["uno"]);
    expect(moved(ana)).toMatchObject({ game: "uno" });
  });
});

describe("trocar de jogo: depois da troca", () => {
  const change = async (w: ReturnType<typeof world>) => {
    const old = await w.room("ludo");
    const [ana] = await w.enter(old, "Ana", "Bia");
    await old.say(ana, { type: "change_game", game: "uno" });
    return old;
  };

  it("quem abre o link antigo é levado pra sala nova, mesmo depois de o servidor reiniciar", async () => {
    const w = world();
    const old = await change(w);
    const again = makeHarness(LudoRoom, { storage: Object.fromEntries(old.store) });
    await again.server.onStart!();
    const zeca = await again.connect("Zeca");
    expect(zeca.sent).toEqual([{ type: "moved", game: "uno", room: "ABCD", by: "Ana" }]);
  });

  it("o endereço antigo expira: a sala volta a ser uma sala nova", async () => {
    const w = world();
    const old = await change(w);
    vi.setSystemTime(Date.now() + MOVED_TTL_MS + 1);
    const [zeca] = await w.enter(old, "Zeca");
    expect(moved(zeca)).toBeUndefined();
    expect(seen(zeca)).toEqual({ host: "Zeca", ids: ["Zeca"], here: ["Zeca"] });
  });

  it("ida e volta: trocar de novo pro primeiro jogo reabre a sala antiga, sem ninguém ser mandado embora", async () => {
    const w = world();
    const old = await change(w);
    for (const c of [...old.conns.values()]) old.drop(c);
    const uno = await w.room("uno");
    const [ana] = await w.enter(uno, "Ana", "Bia");
    await uno.say(ana, { type: "change_game", game: "ludo" });
    expect(moved(ana)).toMatchObject({ game: "ludo", room: "ABCD" });
    const [bia] = await w.enter(old, "Bia");
    expect(moved(bia)).toBeUndefined();
    expect(seen(bia)).toMatchObject({ host: "Ana", ids: ["Ana", "Bia"] });
  });

  it("quem não aparece na sala nova perde o lugar depois de 30s; se era o host, a coroa passa", async () => {
    const w = world();
    await change(w);
    const uno = await w.room("uno");
    const [bia] = await w.enter(uno, "Bia");
    await vi.advanceTimersByTimeAsync(29_000);
    expect(seen(bia).ids).toEqual(["Ana", "Bia"]);
    await vi.advanceTimersByTimeAsync(1_001);
    expect(seen(bia)).toEqual({ host: "Bia", ids: ["Bia"], here: ["Bia"] });
  });

  it("fechar as abas antigas não mexe em nada", async () => {
    const w = world();
    const old = await change(w);
    const reports = old.published.length;
    for (const c of [...old.conns.values()]) old.drop(c);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(old.store.get("state")).toBeNull();
    expect(old.published).toHaveLength(reports);
  });
});

describe("lista de salas: o que cada sala conta de si", () => {
  const last = (h: Harness) => h.published.at(-1) as RoomEntry | null;

  for (const game of GAME_IDS) {
    it(`${GAMES[game].label}: aparece aberta com host e jogadores, e some quando esvazia`, async () => {
      const w = world();
      const h = await w.room(game);
      const [ana, bia] = await w.enter(h, "Ana", "Bia");
      expect(last(h)).toMatchObject({ game, room: "ABCD", phase: "open", host: "Ana", watchers: 0 });
      expect(last(h)!.players).toEqual(["Ana", "Bia"].map((name) => ({ name, avatarUrl: `http://fotos/${name}.png`, bot: false, connected: true })));
      h.drop(bia);
      expect(last(h)!.players.map((p) => p.connected)).toEqual([true, false]);
      h.drop(ana);
      expect(last(h)).toBeNull();
    });
  }

  it("nada secreto vai pra lista (só nome, foto e quem está conectado)", async () => {
    const w = world();
    const h = await w.room("uno");
    const [ana] = await w.enter(h, "Ana", "Bia");
    await h.say(ana, { type: "start" });
    expect(Object.keys(last(h)!).sort()).toEqual(["game", "host", "phase", "players", "room", "since", "watchers"]);
    for (const p of last(h)!.players) expect(Object.keys(p).sort()).toEqual(["avatarUrl", "bot", "connected", "name"]);
  });

  it("conta quem assiste e os robôs, e marca quando a partida começou", async () => {
    vi.setSystemTime(1_000_000);
    const w = world();
    const h = await w.room("ludo");
    const [ana] = await w.enter(h, "Ana");
    await h.say(ana, { type: "add_bot", level: "easy" });
    await h.connect("Zeca");
    expect(last(h)).toMatchObject({ phase: "open", since: 1_000_000, watchers: 1 });
    expect(last(h)!.players.map((p) => p.bot)).toEqual([false, true]);
    vi.setSystemTime(1_060_000);
    await h.say(ana, { type: "start" });
    expect(last(h)).toMatchObject({ phase: "playing", since: 1_060_000 });
  });

  it("sala vazia ou só com gente olhando (ninguém sentado) não aparece", async () => {
    const h = await world().room("uno");
    await h.connect("Zeca");
    expect(h.published.filter(Boolean)).toEqual([]);
  });

  it("só avisa quando algo muda, e repete a cada minuto enquanto tem gente", async () => {
    const w = world();
    const h = await w.room("dobble");
    const [ana] = await w.enter(h, "Ana");
    const n = h.published.length;
    await h.say(ana, { type: "emoji", emoji: "🔥" });
    await h.say(ana, { type: "join", name: "Ana", avatarUrl: "http://fotos/Ana.png" });
    expect(h.published).toHaveLength(n);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 2);
    expect(h.published).toHaveLength(n + 2);
    h.drop(ana);
    const gone = h.published.length;
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 3);
    expect(h.published).toHaveLength(gone);
  });

  it("depois da troca a sala antiga sai da lista e a nova entra quando a primeira pessoa chega", async () => {
    const w = world();
    const old = await w.room("ludo");
    const [ana] = await w.enter(old, "Ana", "Bia");
    await old.say(ana, { type: "change_game", game: "uno" });
    expect(last(old)).toBeNull();
    const uno = await w.room("uno");
    expect(uno.published.filter(Boolean)).toEqual([]);
    await w.enter(uno, "Bia");
    expect(last(uno)).toMatchObject({ game: "uno", host: "Ana" });
    expect(last(uno)!.players.map((p) => [p.name, p.connected])).toEqual([["Ana", false], ["Bia", true]]);
  });
});

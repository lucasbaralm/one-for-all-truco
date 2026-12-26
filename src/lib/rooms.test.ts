import { describe, expect, it } from "vitest";
import { type RoomEntry, isFull, roomAction, roomKey, roomsSummary, sinceLabel, sortRooms } from "./rooms";

const room = (over: Partial<RoomEntry> & { names?: string[] } = {}): RoomEntry => {
  const { names = ["Ana"], ...rest } = over;
  return {
    game: "ludo",
    room: "ABCD",
    phase: "open",
    host: names[0] ?? null,
    players: names.map((name) => ({ name, avatarUrl: null, bot: name.startsWith("Robô"), connected: true })),
    watchers: 0,
    since: 0,
    ...rest,
  };
};

describe("lista de salas", () => {
  it("o que o clique faz: entrar, assistir ou voltar", () => {
    expect(roomAction(room(), "Zé")).toBe("join");
    expect(roomAction(room(), null)).toBe("join");
    expect(roomAction(room({ phase: "playing" }), "Zé")).toBe("watch");
    expect(roomAction(room({ phase: "over" }), "Zé")).toBe("watch");
    expect(roomAction(room({ names: ["Ana", "Bia", "Caio", "Robô Zeca"] }), "Zé")).toBe("watch"); // bots take seats too
    expect(roomAction(room({ phase: "playing" }), "Ana")).toBe("back");
    expect(roomAction(room({ names: ["Ana", "Robô 1"] }), "Robô 1")).toBe("join"); // a person with a bot's name is not the bot
  });

  it("a Fodinha não tem limite de vagas", () => {
    expect(isFull(room({ game: "fodinha", names: Array.from({ length: 20 }, (_, i) => `P${i}`) }))).toBe(false);
    expect(isFull(room({ game: "cara", names: ["Ana", "Bia"] }))).toBe(true);
  });

  it("ordem: a minha, as que dá pra entrar, as cheias, as que já começaram; as mais novas antes", () => {
    const list = [
      room({ room: "JOGO", phase: "playing", since: 900 }),
      room({ room: "CHEIA", game: "cara", names: ["A", "B"], since: 800 }),
      room({ room: "VELHA", since: 100 }),
      room({ room: "NOVA", since: 200 }),
      room({ room: "MINHA", phase: "playing", names: ["Zé"], since: 1 }),
    ];
    expect(sortRooms(list, "Zé").map((r) => r.room)).toEqual(["MINHA", "NOVA", "VELHA", "CHEIA", "JOGO"]);
    expect(list[0].room).toBe("JOGO"); // doesn't touch the original
  });

  it("chave por jogo e código: o mesmo código pode existir em dois jogos", () => {
    expect(roomKey(room())).toBe("ludo:ABCD");
    expect(roomKey(room({ game: "uno" }))).not.toBe(roomKey(room()));
  });

  it("resumo: só as partes que existem", () => {
    const [open, on] = [room(), room({ phase: "playing" })];
    expect(roomsSummary([open])).toBe("1 aberta");
    expect(roomsSummary([open, open, on])).toBe("2 abertas, 1 já começou");
    expect(roomsSummary([on, room({ phase: "over" })])).toBe("2 já começaram");
    expect(roomsSummary([])).toBe("");
  });

  it("há quanto tempo", () => {
    expect(sinceLabel(0, 59_000)).toBe("há instantes");
    expect(sinceLabel(5_000, 0)).toBe("há instantes"); // clocks that disagree
    expect(sinceLabel(0, 3 * 60_000)).toBe("há 3 min");
    expect(sinceLabel(0, 125 * 60_000)).toBe("há 2 h");
  });
});

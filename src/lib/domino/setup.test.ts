import { describe, expect, it } from "vitest";
import { MAX_BOTS, botsSetupMessages, parseBotsSetup } from "./setup";
import { MAX_PLAYERS } from "./engine";

describe("parseBotsSetup", () => {
  it("sem ?bots não é uma sala contra bots", () => {
    expect(parseBotsSetup({})).toBeUndefined();
    expect(parseBotsSetup({ level: "hard", target: "3" })).toBeUndefined();
  });

  it("lê quantidade, nível e alvo, com padrões e limites seguros", () => {
    expect(parseBotsSetup({ bots: "3", level: "hard", target: "10" })).toEqual({ bots: 3, level: "hard", target: 10 });
    expect(parseBotsSetup({ bots: "1", level: "easy", target: "3" })).toEqual({ bots: 1, level: "easy", target: 3 });
    expect(parseBotsSetup({ bots: "2" })).toEqual({ bots: 2, level: "medium", target: 6 });
    expect(parseBotsSetup({ bots: "2", level: "banana", target: "7" })).toEqual({ bots: 2, level: "medium", target: 6 });
    expect(parseBotsSetup({ bots: "abc" })?.bots).toBe(3);
    expect(parseBotsSetup({ bots: "99" })?.bots).toBe(MAX_BOTS);
    expect(parseBotsSetup({ bots: "-4" })?.bots).toBe(1);
    expect(MAX_BOTS).toBe(MAX_PLAYERS - 1);
  });
});

describe("botsSetupMessages", () => {
  it("N bots do nível pedido, o alvo (se não for o padrão) e começar", () => {
    expect(botsSetupMessages({ bots: 3, level: "hard", target: 10 })).toEqual([
      { type: "add_bot", level: "hard" },
      { type: "add_bot", level: "hard" },
      { type: "add_bot", level: "hard" },
      { type: "set_target", target: 10 },
      { type: "start" },
    ]);
    expect(botsSetupMessages({ bots: 1, level: "easy", target: 6 })).toEqual([{ type: "add_bot", level: "easy" }, { type: "start" }]);
  });
});

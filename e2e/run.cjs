#!/usr/bin/env node
// Runs the E2E suites (Monopoly / Banco Imobiliário, Dominó, Adedonha, Cara a Cara, changing game, the room list and the menu) against the real stack (see e2e/kit.cjs).
//
//   node e2e/run.cjs                 # everything
//   node e2e/run.cjs menu solo       # only these
//   SPEED=12 NO_NEXT=1 node e2e/run.cjs server
//   ATTACH=1 node e2e/run.cjs damas  # uses the stack that `node e2e/stack.cjs` left running (nothing is killed at the end)
//   LANES=3 node e2e/run.cjs         # three suites at a time on the same stack (needs about 1 GB of free memory each)
//
// Suites: outside · menu · server · errors · solo-{monopoly,banco} · multi-{monopoly,banco} · build-{monopoly,banco} · layout-{monopoly,banco} · domino · adedonha · cara · cara-edge · rabisco · conchavo · memoria · damas · minas · vinteum · botao · sinuca · minigolfe · trivia · rooms · security
// (shortcuts: `solo`, `multi`, `build` and `layout` = both editions)
// Variables: SPEED (divides the bots' waits on the server, default 8) · NO_NEXT=1 (doesn't bring up Next; `server` only)
// Everything (server, Next, Chrome) comes up and goes down on its own; screenshots go to e2e/out/.

const kit = require("./kit.cjs");

const SUITES = {
  outside: (ctx) => require("./suites/outside.cjs")(ctx),
  menu: (ctx) => require("./suites/menu.cjs")(ctx),
  server: (ctx) => require("./suites/server.cjs")(ctx),
  "solo-monopoly": (ctx) => require("./suites/solo.cjs")(ctx, "monopoly"),
  "solo-banco": (ctx) => require("./suites/solo.cjs")(ctx, "banco"),
  "multi-monopoly": (ctx) => require("./suites/multi.cjs")(ctx, "monopoly"),
  "multi-banco": (ctx) => require("./suites/multi.cjs")(ctx, "banco"),
  "build-monopoly": (ctx) => require("./suites/build.cjs")(ctx, "monopoly"),
  "build-banco": (ctx) => require("./suites/build.cjs")(ctx, "banco"),
  "layout-monopoly": (ctx) => require("./suites/layout.cjs")(ctx, "monopoly"),
  "layout-banco": (ctx) => require("./suites/layout.cjs")(ctx, "banco"),
  errors: (ctx) => require("./suites/errors.cjs")(ctx),
  adedonha: (ctx) => require("./suites/adedonha.cjs")(ctx),
  domino: (ctx) => require("./suites/domino.cjs")(ctx),
  cara: (ctx) => require("./suites/cara.cjs")(ctx),
  "cara-edge": (ctx) => require("./suites/cara-edge.cjs")(ctx),
  rabisco: (ctx) => require("./suites/rabisco.cjs")(ctx),
  conchavo: (ctx) => require("./suites/conchavo.cjs")(ctx),
  memoria: (ctx) => require("./suites/memoria.cjs")(ctx),
  damas: (ctx) => require("./suites/damas.cjs")(ctx),
  minas: (ctx) => require("./suites/minas.cjs")(ctx),
  vinteum: (ctx) => require("./suites/vinteum.cjs")(ctx),
  botao: (ctx) => require("./suites/botao.cjs")(ctx),
  sinuca: (ctx) => require("./suites/sinuca.cjs")(ctx),
  minigolfe: (ctx) => require("./suites/minigolfe.cjs")(ctx),
  trivia: (ctx) => require("./suites/trivia.cjs")(ctx),
  rooms: (ctx) => require("./suites/rooms.cjs")(ctx),
  security: (ctx) => require("./suites/security.cjs")(ctx),
};

/** Suites that can't share the stack with others: the room list starts empty, the marathon measures the server. */
const ALONE = new Set(["rooms", "server"]);
/** Suites that open people in the shared browser; in the others each person has their own, and an idle one costs 350 MB. */
const SHARED = new Set(["errors", "rooms", "security"]);
const GROUPS = { solo: ["solo-monopoly", "solo-banco"], multi: ["multi-monopoly", "multi-banco"], layout: ["layout-monopoly", "layout-banco"], build: ["build-monopoly", "build-banco"] };

(async () => {
  const asked = process.argv.slice(2);
  const wanted = asked.length ? asked.flatMap((a) => GROUPS[a] || [a]) : Object.keys(SUITES);
  for (const w of wanted) if (!SUITES[w]) throw new Error(`suíte desconhecida: ${w} (use: ${Object.keys(SUITES).join(", ")})`);
  const onlyServer = wanted.every((w) => w === "server");
  const stack = process.env.ATTACH ? await kit.attachStack() : await kit.startStack({ speed: Number(process.env.SPEED) || 8, next: !(process.env.NO_NEXT || onlyServer) });
  let browser = null;
  let ok = false;
  try {
    if (!onlyServer && (!process.env.ATTACH || wanted.some((w) => SHARED.has(w)))) browser = await kit.launchBrowser();
    const ctx = { stack, browser };
    // Next (dev) compiles each route on a browser's FIRST visit, and that can take a minute: warms up first,
    // otherwise the first suite times out waiting for the screen (looks like a game failure, but it's just compilation).
    if (browser && !process.env.NO_WARMUP && !process.env.ATTACH) {
      const t0 = Date.now();
      const w = await kit.newUser(browser, "Aquece", { shared: true });
      for (const path of ["/lobby", "/lobby/monopoly", "/lobby/banco", "/monopoly/AQUECE1?bots=1&level=easy&limit=20", "/banco/AQUECE2?bots=1&level=easy&limit=20"]) {
        await w.page.goto(`${kit.BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 240000 }).catch(() => {});
        if (path.includes("bots=")) await w.page.waitForSelector("[data-mono-game]", { timeout: 240000 }).catch(() => {});
        else await w.page.waitForSelector("a, button", { timeout: 120000 }).catch(() => {});
      }
      await w.close();
      console.log(`  (aquecimento do Next: ${Math.round((Date.now() - t0) / 1000)}s)`);
    }
    const runSuite = async (w) => {
      const t0 = Date.now();
      try {
        await SUITES[w](ctx);
      } catch (e) {
        kit.check(`a suíte '${w}' terminou sem estourar`, false, String(e && e.stack ? e.stack : e).split("\n").slice(0, 4).join(" | "));
      }
      kit.say(`  (${w}: ${Math.round((Date.now() - t0) / 1000)}s)`);
    };
    const lanes = Math.max(1, Number(process.env.LANES) || 1);
    if (lanes === 1) for (const w of wanted) await runSuite(w);
    else {
      // Every suite makes its own rooms and people, so they don't get in each other's way, except ALONE.
      for (const w of wanted.filter((x) => ALONE.has(x))) await runSuite(w);
      const queue = wanted.filter((x) => !ALONE.has(x));
      await Promise.all(
        Array.from({ length: lanes }, async () => {
          for (let w = queue.shift(); w; w = queue.shift()) {
            const next = w;
            await kit.buffered(() => runSuite(next));
          }
        })
      );
    }
    kit.suite("Nada de outros sites (depois de todas as suítes)");
    kit.check("nenhuma tela pediu arquivo a outro site", kit.outside.size === 0, [...kit.outside].slice(0, 5));
    // The fake Supabase behaves like the locked-down database: after ALL suites, nothing may have been refused.
    kit.suite("Banco trancado (depois de todas as suítes)");
    const sec = stack.mock.security;
    kit.check("todo histórico foi gravado com a chave do servidor (nenhuma tentativa com a chave pública)", sec.historyRejected.length === 0, sec.historyRejected.slice(0, 3));
    kit.check("ninguém tocou na tabela rooms (a Fodinha guarda a partida no próprio servidor)", sec.roomsHits.length === 0, sec.roomsHits.slice(0, 3));
    ok = kit.summary();
  } finally {
    if (browser) await browser.close().catch(() => {});
    await stack.stop();
  }
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});

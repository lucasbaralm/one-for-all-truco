// "domino" suite: Dominó played THROUGH THE SCREEN against the real room server, checked against the server state.
//   • solo: me + 3 bots (hard) in partnerships, to 3 points: every one of my moves is made by clicking a highlighted tile
//     in the hand (and an end of the line when the tile fits both); before each move the screen must agree with the
//     server (my tiles, which ones are playable, the line, the score); the hands of the others never reach my
//     browser while the hand is on; the layout is measured at real usable screen sizes once the line is long
//     (nothing overflows, every tile of the line inside the table and none on top of another, playable tiles
//     reachable); game over and the match_history row ("Dupla ..." as winner).
//   • duo: two people, no bots, so there is a boneyard: the "Comprar" button, the lobby target picked by the host only,
//     each one's hand secret from the other, a spectator seeing no hand at all.
// PNGs in e2e/out/.

const { BASE, suite, check, say, newUser, waitSel, sleep, shot, peek, waitFor, exists } = require("../kit.cjs");

const VIEWPORTS = [
  { name: "1536x730", w: 1536, h: 730 },
  { name: "1366x633", w: 1366, h: 633 },
  { name: "960x945", w: 960, h: 945 },
  { name: "412x780", w: 412, h: 780 },
  { name: "360x650", w: 360, h: 650 },
  { name: "780x360-paisagem", w: 780, h: 360 },
];
const DESKTOP = { width: 1536, height: 730 };

const rid = () => "D" + Math.random().toString(36).slice(2, 6).toUpperCase();
const view = (room, name) => peek(room, "domino", name);

/** What the screen shows right now (my hand, the playable tiles, the line, the score). */
const screenState = (page) =>
  page.evaluate(() => {
    const hand = [...document.querySelectorAll("[data-domino-hand] button[data-domino-tile]")];
    const chain = document.querySelector("[data-domino-chain]");
    const sides = [...document.querySelectorAll("[data-domino-score] [data-side]")];
    return {
      hand: hand.length,
      legal: hand.filter((b) => b.getAttribute("data-legal") === "true").length,
      chain: chain ? Number(chain.getAttribute("data-tiles")) : -1,
      scores: sides.map((s) => Number(s.getAttribute("data-points"))),
    };
  });

/** Layout at one size, measured in the DOM. */
async function layoutAt(page, vp, label) {
  await page.setViewport({ width: vp.w, height: vp.h });
  await sleep(800);
  const m = await page.evaluate(() => {
    // The Next.js dev tools badge only exists in `next dev`: not part of the game screen.
    document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none"));
    const R = (el) => el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const out = { overflowX: document.documentElement.scrollWidth - vw, problems: [], minTile: Infinity, tiles: 0 };
    const chain = document.querySelector("[data-domino-chain]");
    if (!chain) {
      out.problems.push("sem [data-domino-chain]");
      return out;
    }
    const c = R(chain);
    if (c.left < -1 || c.top < -1 || c.right > vw + 1 || c.bottom > vh + 1) out.problems.push(`a mesa sai da tela ${JSON.stringify([c.left, c.top, c.right, c.bottom].map(Math.round))}`);
    const tiles = [...chain.querySelectorAll("[data-chain-tile]")].map(R);
    out.tiles = tiles.length;
    tiles.forEach((t, i) => {
      out.minTile = Math.min(out.minTile, Math.min(t.width, t.height));
      if (t.left < c.left - 1 || t.top < c.top - 1 || t.right > c.right + 1 || t.bottom > c.bottom + 1) out.problems.push(`pedra ${i} fora da mesa`);
      for (let j = i + 1; j < tiles.length; j++) {
        const u = tiles[j];
        const w = Math.min(t.right, u.right) - Math.max(t.left, u.left);
        const h = Math.min(t.bottom, u.bottom) - Math.max(t.top, u.top);
        if (w > 1.5 && h > 1.5) out.problems.push(`pedras ${i} e ${j} uma em cima da outra (${Math.round(w)}x${Math.round(h)})`);
      }
    });
    for (const b of document.querySelectorAll('[data-domino-hand] button[data-legal="true"]')) {
      b.scrollIntoView({ block: "nearest", inline: "center" });
      const r = R(b);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!(r.top >= -1 && r.bottom <= vh + 1 && r.left >= -1 && r.right <= vw + 1) || !hit || !(hit === b || b.contains(hit))) {
        out.problems.push(`pedra jogável ${b.getAttribute("data-domino-tile")} fora da tela ou coberta (hit=${hit ? hit.outerHTML.slice(0, 60) : null})`);
      }
    }
    const score = document.querySelector("[data-domino-score]");
    if (!score) out.problems.push("sem placar");
    else {
      const s = R(score);
      if (s.top < -1 || s.bottom > vh + 1 || s.left < -1 || s.right > vw + 1) out.problems.push("placar fora da tela");
    }
    return out;
  });
  check(`${label} @${vp.name}: nada vaza pro lado`, m.overflowX <= 1, m.overflowX);
  check(`${label} @${vp.name}: linha inteira na mesa, sem pedra sobreposta, jogáveis clicáveis, placar visível (${m.tiles} pedras, menor lado ${Math.round(m.minTile)}px)`, m.problems.length === 0, m.problems.slice(0, 4));
  check(`${label} @${vp.name}: as pedras da linha têm tamanho pra ler (≥ 14px)`, m.minTile >= 14, Math.round(m.minTile));
  await shot(page, `domino-${label}-${vp.name}.png`);
}

/**
 * Waits for the element to stop moving and returns how long it moved (ms). The hand slides for a moment when a tile enters or
 * leaves: a click aimed during that slide lands on the neighbour tile, which is disabled, and the move never happens. A person
 * can't react that fast, this driver can.
 */
const settled = (page, sel) =>
  page.evaluate(
    (s) =>
      new Promise((done) => {
        const t0 = performance.now();
        let last = "";
        let since = t0;
        const look = () => {
          const r = document.querySelector(s)?.getBoundingClientRect();
          const now = performance.now();
          const at = r ? `${Math.round(r.left)},${Math.round(r.top)}` : "";
          if (at !== last) {
            last = at;
            since = now;
          }
          if ((r && now - since >= 100) || now - t0 > 3000) done(Math.round(since - t0));
          else requestAnimationFrame(look);
        };
        look();
      }),
    sel
  );

/** Records in the page what each click really hit, to explain a move that never reached the server. */
const watchClicks = (page) =>
  page.evaluate(() => {
    window.__clicks = [];
    if (window.__watching) return;
    window.__watching = true;
    const name = (e) => (e && e.closest && (e.closest("button")?.outerHTML || e.outerHTML)) || String(e);
    for (const type of ["pointerdown", "pointerup", "click"])
      window.addEventListener(type, (e) => window.__clicks.push(`${type}@${Math.round(e.clientX)},${Math.round(e.clientY)} ${name(e.target).slice(0, 150)}`), true);
  });
const clickReport = (page) =>
  page.evaluate(() => {
    const cards = [...document.querySelectorAll("[data-domino-hand] button[data-domino-tile]")].map((b) => {
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return `${b.dataset.dominoTile}${b.dataset.legal === "true" ? "*" : ""}${b.dataset.selected ? "!" : ""}${hit === b || b.contains(hit) ? "" : ` coberta por ${hit && hit.outerHTML.slice(0, 80)}`}`;
    });
    return { clicks: window.__clicks, cards, ends: [...document.querySelectorAll("[data-domino-end]")].map((e) => e.dataset.dominoEnd), status: [...document.querySelectorAll("[data-domino-status]")].map((e) => e.textContent) };
  });

/**
 * Plays every human seat of `users` through the screen until the match ends. Before each move the screen is
 * compared with the server. Returns counters for the final checks.
 */
async function playThrough(room, users, { onMyTurn, maxMs = 8 * 60_000 } = {}) {
  const stats = { slide: 0, moves: 0, draws: 0, endChoices: 0, mismatches: [], leaks: 0, lastSeq: {} };
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const first = await view(room, users[0].name);
    if (first.phase === "game_over") return stats;
    let acted = false;
    for (const u of users) {
      const v = await view(room, u.name);
      if (v.phase === "playing" && v.revealed) stats.leaks++;
      const seat = v.players.findIndex((p) => p.id === u.name);
      if (v.phase !== "playing" || v.turn !== seat || v.autoPass) continue;
      // The screen has to agree with the server before I act.
      const agree = await waitFor(async () => {
        const s = await screenState(u.page);
        return s.hand === v.hand.length && s.legal === v.legal.length && s.chain === v.chain.length && s.scores.join() === v.scores.join();
      }, 6000, "a tela concordar com o servidor").catch(() => false);
      if (!agree) stats.mismatches.push({ who: u.name, screen: await screenState(u.page), srv: { hand: v.hand.length, legal: v.legal.length, chain: v.chain.length, scores: v.scores } });
      if (onMyTurn) await onMyTurn(u, v);
      await watchClicks(u.page);
      let asked = null;
      if (v.legal.length > 0) {
        stats.slide = Math.max(stats.slide, await settled(u.page, '[data-domino-hand] button[data-legal="true"]'));
        await u.page.click('[data-domino-hand] button[data-legal="true"]');
        // A tile that fits both ends (different numbers) asks which end: pick one.
        asked = await waitFor(() => exists(u.page, "[data-domino-end]"), 700, "a escolha da ponta").catch(() => false);
        if (asked) {
          stats.endChoices++;
          await u.page.click('[data-domino-end="right"]');
        }
      } else if (v.canDraw) {
        await u.page.click("[data-domino-draw]");
        stats.draws++;
      } else continue;
      const moved = await waitFor(async () => (await view(room, u.name)).eventSeq !== v.eventSeq, 8000, "o servidor aceitar a jogada").catch(() => false);
      if (!moved) {
        const what = { who: u.name, stuck: true, move: v.legal.length > 0 ? "tile" : "draw", asked, legal: v.legal, ends: v.ends, chain: v.chain.length, hand: v.handNumber, ...(await clickReport(u.page)) };
        stats.mismatches.push(what);
        say(`      jogada ignorada: ${JSON.stringify(what)}`);
        await shot(u.page, `domino-ignorada-${room}-${stats.moves}.png`);
      }
      stats.moves++;
      acted = true;
    }
    if (!acted) await sleep(120);
  }
  throw new Error("a partida não acabou a tempo");
}

module.exports = async function domino({ browser, stack }) {
  // ── solo: me + 3 bots, partnerships ─────────────────────────────────────────
  {
    suite("Dominó: eu + 3 bots (duplas, até 3 pontos)");
    const room = rid();
    const me = await newUser(browser, "Lia");
    try {
      await me.page.goto(`${BASE}/domino/${room}?bots=3&level=hard&target=3`, { waitUntil: "domcontentloaded" });
      await waitSel(me.page, "[data-domino-chain]", 90000);
      const v0 = await view(room, "Lia");
      check("a sala tem 4 lugares: eu + 3 bots", v0.players.length === 4 && v0.players.filter((p) => p.bot).length === 3, v0.players.map((p) => p.id));
      const mySeat = v0.players.findIndex((p) => p.id === "Lia");
      const partner = v0.players[(mySeat + 2) % 4];
      check("o meu parceiro senta na minha frente e está na minha dupla", partner.side === v0.players[mySeat].side, v0.players.map((p) => [p.id, p.side]));
      check("a meta escolhida na URL vale (3 pontos)", v0.target === 3, v0.target);
      check("com 4 na mesa não existe monte", v0.boneyard === 0, v0.boneyard);
      const spectator = await view(room, "Zed");
      check("quem só assiste não recebe mão nenhuma", spectator.hand.length === 0 && spectator.revealed === null && spectator.legal.length === 0);

      let shotDone = false;
      const stats = await playThrough(room, [me], {
        onMyTurn: async (u, v) => {
          if (shotDone || v.chain.length < 12) return;
          shotDone = true;
          suite("Dominó: layout com a linha comprida");
          for (const vp of VIEWPORTS) await layoutAt(u.page, vp, "jogando");
          await u.page.setViewport(DESKTOP);
          await sleep(500);
          suite("Dominó: eu + 3 bots (duplas, até 3 pontos)");
        },
      });
      check(`a tela bateu com o servidor antes de cada jogada (${stats.moves} jogadas, ${stats.endChoices} escolhas de ponta)`, stats.mismatches.length === 0, stats.mismatches.slice(0, 3));
      check("as mãos dos outros nunca chegaram durante a mão", stats.leaks === 0, stats.leaks);
      check("o layout foi medido com a linha comprida", shotDone);

      await waitSel(me.page, ".fixed.inset-0", 30000).catch(() => {});
      const fv = await view(room, "Lia");
      check("a partida acabou com uma dupla na meta", fv.phase === "game_over" && fv.winnerSide !== null && fv.scores[fv.winnerSide] >= 3, { phase: fv.phase, scores: fv.scores, w: fv.winnerSide });
      const txt = await me.page.evaluate(() => document.body.innerText);
      const won = fv.winnerSide === fv.players[mySeat].side;
      check("o fim de jogo fala com a dupla de quem olha", won ? /Vocês venceram/i.test(txt) : /Vocês perderam/i.test(txt), txt.slice(0, 160));
      await shot(me.page, "domino-fim-1536x730.png");
      await waitFor(() => stack.mock.history.some((h) => h.room_id === `DOMINO:${room}`), 10000, "o histórico").catch(() => {});
      const row = stack.mock.history.find((h) => h.room_id === `DOMINO:${room}`);
      check("a partida foi pro histórico com o prefixo DOMINO: e a dupla vencedora", !!row && /^Dupla /.test(row.winner_name) && row.players_summary.length === 4, row);
      check("nenhum erro no console", me.errors.length === 0, me.errors.slice(0, 3));
    } finally {
      await me.close();
    }
  }

  // ── duo: two people, boneyard ─────────────────────────────────────────────
  {
    suite("Dominó: duas pessoas (com monte)");
    const room = rid();
    const ana = await newUser(browser, "Ana");
    const beto = await newUser(browser, "Beto");
    try {
      await ana.page.goto(`${BASE}/domino/${room}`, { waitUntil: "domcontentloaded" });
      await waitSel(ana.page, "[data-target]", 90000);
      await beto.page.goto(`${BASE}/domino/${room}`, { waitUntil: "domcontentloaded" });
      await waitFor(async () => (await view(room, "Ana")).players.length === 2, 20000, "as duas pessoas na sala");
      await ana.page.click('[data-target="3"]');
      await waitFor(async () => (await view(room, "Beto")).target === 3, 8000, "a meta mudar").catch(() => {});
      check("o host escolhe a meta e todo mundo recebe", (await view(room, "Beto")).target === 3);
      const betoCan = await beto.page.$eval('[data-target="10"]', (e) => !e.disabled).catch(() => false);
      check("quem não é host não muda a meta", !betoCan);
      await shot(ana.page, "domino-lobby-1536x730.png");
      const start = await ana.page.$$eval("button", (bs) => {
        const b = bs.find((x) => /iniciar partida|começar/i.test(x.innerText) && !x.disabled);
        if (b) b.click();
        return !!b;
      });
      check("o host consegue começar com 2 pessoas", start);
      await waitFor(async () => (await view(room, "Ana")).phase === "playing", 20000, "a partida começar");
      const va = await view(room, "Ana");
      const vb = await view(room, "Beto");
      check("com 2 na mesa sobram 14 pedras no monte (7 pra cada)", va.boneyard === 14 && va.hand.length + vb.hand.length + va.chain.length === 14, { boneyard: va.boneyard, a: va.hand.length, b: vb.hand.length, chain: va.chain.length });
      check("a Ana não recebe as pedras do Beto (e vice-versa)", va.hand.every((t) => !vb.hand.includes(t)) && !("hands" in va));
      const stats = await playThrough(room, [ana, beto]);
      check(`as telas bateram com o servidor antes de cada jogada (${stats.moves} jogadas, ${stats.draws} compras)`, stats.mismatches.length === 0, stats.mismatches.slice(0, 3));
      const fv = await view(room, "Ana");
      check("a partida acabou com alguém na meta", fv.phase === "game_over" && fv.scores.some((s) => s >= 3), fv.scores);
      const drawn = fv.standings.reduce((n, s) => n + s.drawn, 0);
      say(`  · a mão levou no máximo ${stats.slide} ms pra parar de deslizar`);
      check("o histórico de compras bate com os cliques em Comprar (cada clique compra 1 ou mais)", drawn >= stats.draws, { drawn, clicks: stats.draws });
      for (const u of [ana, beto]) check(`${u.name}: nenhum erro no console`, u.errors.length === 0, u.errors.slice(0, 3));
    } finally {
      await ana.close();
      await beto.close();
    }
  }
};

/* eslint-disable @typescript-eslint/no-require-imports -- the E2E scripts are plain CommonJS */
// "vinteum" suite: Vinte e Um played THROUGH THE SCREEN against the real room server, checked against the server state.
//   • solo: from the game page (rounds, bots, level) to the end against 2 bots, betting with the chips and pressing Mais uma,
//     Parar and Dobrar; what is on the table is compared with the server all along; a reload in the middle; the history row;
//     "Jogar de novo" starts from 100 chips again.
//   • duo: two people and somebody watching: rounds chosen by the host only, the bet, one more card, stop and double; the
//     house's second card face down for the three of them until everybody is done, and no result before the house opens its
//     last card; the rematch from the room; one of them closing the browser doesn't hold the table.
//   • layout: 6 seats measured at real usable screen sizes while betting, playing and in the result.
// PNGs in e2e/out/vinteum-*.

const { BASE, suite, check, say, newUser, waitSel, sleep, shot, peek, rawPlayer, waitFor, exists } = require("../kit.cjs");

const VIEWPORTS = [
  { name: "1536x730", w: 1536, h: 730 },
  { name: "1366x633", w: 1366, h: 633 },
  { name: "960x945", w: 960, h: 945 },
  { name: "412x780", w: 412, h: 780 },
  { name: "360x650", w: 360, h: 650 },
  { name: "780x360-paisagem", w: 780, h: 360 },
];
const DESKTOP = { width: 1536, height: 730 };
const PHONE = { width: 412, height: 780 };

/** A person whose failed requests are written down with their address (the console only says "404"). */
async function person(browser, name, viewport) {
  const u = await newUser(browser, name, { viewport });
  u.failed = [];
  u.page.on("response", (r) => {
    // the root of the room server is how the site asks "are you up?" (src/lib/services.ts): it answers 404 on purpose
    if (r.status() >= 400 && !/:1999\/$/.test(r.url())) u.failed.push(`${r.status()} ${r.url()}`);
  });
  return u;
}
const complaints = (u) => [...u.errors.filter((e) => !/Failed to load resource/.test(e)).map((e) => e.slice(0, 300)), ...u.failed];

const rid = () => "V" + Math.random().toString(36).slice(2, 6).toUpperCase();
/** The Worker restarts by itself when a file of it changes: one more try before calling it a failure. */
const view = (room, name) => peek(room, "vinteum", name).catch(() => sleep(1500).then(() => peek(room, "vinteum", name)));

// ── the same table, seen from both sides ────────────────────────────────────

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const nameOf = (c) => (c === null ? "back" : RANKS[c % 13] + "♠♥♦♣"[Math.floor(c / 13)]);
/** The suite's own count, so a mistake in the engine would show. */
function count(cards) {
  let points = 0;
  let aces = 0;
  for (const c of cards) {
    const r = c % 13;
    points += r === 0 ? 1 : Math.min(10, r + 1);
    if (r === 0) aces++;
  }
  return aces > 0 && points + 10 <= 21 ? { points: points + 10, soft: true } : { points, soft: false };
}
const label = (cards, done) => {
  const { points, soft } = count(cards);
  return cards.length === 0 ? null : soft && !done && points < 21 ? `${points} ou ${points - 10}` : String(points);
};

const screen = (page) =>
  page.evaluate(() => {
    const table = document.querySelector("[data-v21-phase]");
    if (!table) return null;
    const cards = (el) => (el ? [...el.querySelectorAll("[data-card]")].map((c) => c.getAttribute("data-card")) : []);
    const read = (sel) => document.querySelector(sel)?.textContent ?? null;
    const me = document.querySelector("[data-v21-me]");
    const seats = {};
    for (const s of document.querySelectorAll("[data-v21-seat]")) {
      const id = s.getAttribute("data-v21-seat");
      seats[id] = { cards: cards(s), total: s.querySelector("[data-v21-total]")?.textContent ?? null, chips: Number(s.querySelector("[data-v21-chips]").textContent) };
    }
    return {
      phase: table.getAttribute("data-v21-phase"),
      round: Number(table.getAttribute("data-v21-round")),
      house: cards(document.querySelector("[data-v21-house]")),
      houseTotal: read('[data-v21-total="house"]'),
      me: me ? { cards: cards(me), total: read('[data-v21-total="me"]'), chips: Number(read('[data-v21-chips="me"]')) } : null,
      seats,
    };
  });

function expected(v, id) {
  const one = (p) => ({ cards: p.cards.map(nameOf), total: label(p.cards, p.done), chips: p.chips });
  const mine = v.players.find((p) => p.id === id);
  const up = v.house.filter((c) => c !== null);
  return {
    phase: v.phase,
    round: v.round,
    house: v.house.map(nameOf),
    houseTotal: label(up, up.length === v.house.length),
    me: mine ? one(mine) : null,
    seats: Object.fromEntries(v.players.filter((p) => p.id !== id).map((p) => [p.id, one(p)])),
  };
}

/** Waits until the screen and the server say the same thing. Returns null, or the last difference. */
async function differs(page, room, id, ms = 2500) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    const v = await view(room, id);
    const s = await screen(page);
    const want = expected(v, id);
    if (JSON.stringify(s) === JSON.stringify(want)) return null;
    last = { tela: s, servidor: want };
    await sleep(60);
  }
  return last;
}

/** Writes down, inside the page, every different thing the table showed (the reveal is too quick to follow from here). */
const record = (page) =>
  page.evaluate(() => {
    window.__v21 = [];
    let last = "";
    setInterval(() => {
      const t = document.querySelector("[data-v21-phase]");
      if (!t || t.getAttribute("data-v21-phase") !== "result") return;
      const house = [...document.querySelectorAll("[data-v21-house] [data-card]")].map((c) => c.getAttribute("data-card"));
      const mine = document.querySelector("[data-v21-outcome]")?.getAttribute("data-v21-outcome") ?? "";
      const pills = document.querySelectorAll(".v21-note-pill.v21-even, .v21-result.v21-good, .v21-result.v21-bad, .v21-result.v21-even").length;
      const now = { round: Number(t.getAttribute("data-v21-round")), house, told: mine !== "" || pills > 0 };
      const key = JSON.stringify(now);
      if (key !== last) window.__v21.push(now);
      last = key;
    }, 20);
  });
/** Results told before the house had opened everything. */
function early(seen) {
  const bad = [];
  let steps = 0;
  for (const round of new Set(seen.map((s) => s.round))) {
    const list = seen.filter((s) => s.round === round);
    const full = Math.max(...list.map((s) => s.house.length));
    steps = Math.max(steps, new Set(list.map((s) => s.house.join())).size);
    for (const s of list) if (s.told && (s.house.includes("back") || s.house.length < full)) bad.push(s);
  }
  return { bad, steps };
}

// ── playing with the mouse ──────────────────────────────────────────────────

const press = async (page, sel) => {
  await page.waitForSelector(`${sel}:not([disabled])`, { timeout: 3000 });
  await page.click(sel);
};

/** Bets with the chip buttons. */
async function bet(page, ...chips) {
  for (const c of chips) await press(page, `[data-v21-chip="${c}"]`);
  await press(page, "[data-v21-bet]");
}

const mineOf = (v, id) => v.players.find((p) => p.id === id);

/** One match against bots, all by clicks. */
async function playSolo(page, room, id, { reloadAt } = {}) {
  const out = { mismatches: [], hits: 0, stands: 0, doubles: 0, bets: 0, reload: null, compared: 0 };
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    const v = await view(room, id);
    const me = mineOf(v, id);
    if (v.phase === "game_over") return { ...out, last: v };
    try {
      if (v.phase === "betting" && me.outAt === 0 && me.bet === 0) {
        const chips = me.chips >= 35 ? [25, 10] : ["all"];
        const want = me.chips >= 35 ? 35 : me.chips;
        await bet(page, ...chips);
        await waitFor(async () => mineOf(await view(room, id), id).bet >= want, 3000, "a aposta chegar");
        out.bets++;
      } else if (v.phase === "playing" && me.bet > 0 && !me.done) {
        const d = await differs(page, room, id, 1500);
        out.compared++;
        if (d) out.mismatches.push(d);
        if (reloadAt === v.round && !out.reload) {
          await page.reload({ waitUntil: "domcontentloaded" });
          await waitSel(page, "[data-v21-phase]", 20000);
          out.reload = { diff: await differs(page, room, id, 4000) };
          await record(page);
          continue;
        }
        const now = mineOf(await view(room, id), id);
        if (now.done) continue;
        const { points } = count(now.cards);
        const can = await exists(page, '[data-v21-move="double"]:not([disabled])');
        const move = can && points >= 9 && points <= 11 ? "double" : points < 15 ? "hit" : "stand";
        await press(page, `[data-v21-move="${move}"]`);
        out[`${move}s`]++;
        await waitFor(async () => {
          const p = mineOf(await view(room, id), id);
          return p.done || p.cards.length > now.cards.length || p.cards.length === 0;
        }, 3000, `a jogada ${move}`);
      } else await sleep(80);
    } catch (e) {
      // the clock may run out between looking and clicking
      const after = await view(room, id);
      if (after.phase === v.phase && after.round === v.round && JSON.stringify(mineOf(after, id)) === JSON.stringify(me)) out.mismatches.push(String(e));
    }
  }
  throw new Error("a partida não acabou em 90 s");
}

const clickText = (page, re) =>
  page.evaluate((source) => {
    const b = [...document.querySelectorAll("button")].find((x) => new RegExp(source, "i").test(x.innerText) && !x.disabled);
    if (b) b.click();
    return !!b;
  }, re.source);

async function solo({ stack, browser }) {
  suite("Vinte e Um: contra bots, do começo ao fim");
  const u = await person(browser, "Lia", DESKTOP);
  const { page } = u;
  try {
    await page.goto(`${BASE}/lobby/vinteum`, { waitUntil: "domcontentloaded" });
    await waitSel(page, "[data-kit-playbots]", 90000);
    await sleep(400);
    await clickText(page, /^2$/);
    await clickText(page, /^Difícil$/);
    await page.click('[data-choice="Partida"] [data-option="5"]');
    await shot(page, "vinteum-pagina-1536x730.png");
    check("a página avisa que as fichas são de brincadeira", /fichas são de brincadeira/i.test(await page.evaluate(() => document.body.innerText)));
    await page.click("[data-kit-playbots]");
    await waitSel(page, "[data-v21-phase]", 60000);
    const room = new URL(page.url()).pathname.split("/").pop();
    const first = await view(room, "Lia");
    check("a sala nasce com 2 bots difíceis, 5 rodadas e 100 fichas pra cada um", first.rounds === 5 && first.players.length === 3 && first.players.filter((p) => p.bot === "hard").length === 2 && first.players.every((p) => p.chips + p.bet === 100), first);
    await record(page);
    const r = await playSolo(page, room, "Lia", { reloadAt: 2 });
    check(`tela igual ao servidor em ${r.compared} momentos (${r.bets} apostas, ${r.hits} mais uma, ${r.stands} parar, ${r.doubles} dobrar)`, r.mismatches.length === 0 && r.bets > 0, r.mismatches.slice(0, 2));
    if (r.reload) check("recarregar no meio da mão volta pra mesma mesa", r.reload.diff === null, r.reload.diff);
    else say("  · as fichas acabaram antes da rodada do F5 (a dupla também recarrega)");
    const seen = early(await page.evaluate(() => window.__v21));
    check(`nenhum resultado aparece antes de a banca abrir a última carta (até ${seen.steps} passos)`, seen.bad.length === 0 && seen.steps >= 2, seen.bad.slice(0, 2));
    await waitFor(() => page.evaluate(() => /Jogar de novo/.test(document.body.innerText)), 8000, "o fim na tela");
    await sleep(700);
    await shot(page, "vinteum-fim-1536x730.png");
    const s = r.last.standings;
    const body = await page.evaluate(() => document.body.innerText);
    check("o fim mostra as fichas de todo mundo", s.every((x) => body.includes(x.name) && (x.chips > 0 ? body.includes(`${x.chips} ficha`) : body.includes("saiu na"))), s);
    await waitFor(() => stack.mock.history.some((h) => h.room_id === `VINTEUM:${room}`), 8000, "o histórico").catch(() => {});
    const row = stack.mock.history.find((h) => h.room_id === `VINTEUM:${room}`);
    check("histórico gravado com o vencedor e as fichas", !!row && row.winner_name === s[0].name && JSON.stringify(row.players_summary) === JSON.stringify(s.map((x) => ({ name: x.name, score: x.chips }))), row);
    await clickText(page, /Jogar de novo/);
    await waitFor(async () => {
      const v = await view(room, "Lia");
      return v.gameNumber === 2 && v.phase === "betting";
    }, 10000, "a outra partida").catch(() => {});
    const again = await view(room, "Lia");
    check("jogar de novo começa do zero: 100 fichas pra cada um", again.gameNumber === 2 && again.round === 1 && again.players.every((p) => p.chips + p.bet === 100), again.players);
    check("nenhum erro no console", complaints(u).length === 0, complaints(u).slice(0, 3));
  } finally {
    await u.close();
  }
}

async function duo({ browser }) {
  suite("Vinte e Um: duas pessoas e alguém assistindo");
  const room = rid();
  const [ana, beto, zeca] = await Promise.all([person(browser, "Ana", DESKTOP), person(browser, "Beto", PHONE), person(browser, "Zeca", DESKTOP)]);
  const url = `${BASE}/vinteum/${room}`;
  try {
    await ana.page.goto(url, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, '[data-seat="Ana"]', 90000);
    await beto.page.goto(url, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, '[data-seat="Beto"]', 30000);
    await ana.page.click('[data-choice="Partida"] [data-option="5"]');
    await waitFor(() => exists(beto.page, '[data-choice="Partida"] [data-option="5"]'), 6000, "as rodadas na tela do Beto").catch(() => {});
    check("o host escolhe as rodadas e o outro só vê a escolhida", (await view(room, "Beto")).rounds === 5 && (await beto.page.$$eval('[data-choice="Partida"] [data-option]', (b) => b.length === 1 && b[0].disabled)));
    await sleep(300);
    await shot(ana.page, "vinteum-lobby-1536x730.png");
    await ana.page.click("[data-kit-start]");
    await Promise.all([waitSel(ana.page, "[data-v21-betting]", 15000), waitSel(beto.page, "[data-v21-betting]", 15000), zeca.page.goto(url, { waitUntil: "domcontentloaded" })]);
    await record(ana.page);

    // the bet: chips add up, "Limpar" empties, less than the minimum is refused
    check("sem ficha na aposta o botão não vale", await ana.page.$eval("[data-v21-bet]", (b) => b.disabled));
    await press(ana.page, '[data-v21-chip="50"]');
    check("não dá pra pôr mais do que tem", await ana.page.$eval('[data-v21-chip="50"]', (b) => !b.disabled));
    await press(ana.page, '[data-v21-chip="clear"]');
    await bet(ana.page, 10, 5);
    await waitFor(async () => mineOf(await view(room, "Ana"), "Ana").bet === 15, 3000, "a aposta da Ana").catch(() => {});
    const v1 = await view(room, "Ana");
    check("apostar 10 + 5 vale 15 e sai das fichas", mineOf(v1, "Ana").bet === 15 && mineOf(v1, "Ana").chips === 85, mineOf(v1, "Ana"));
    await bet(beto.page, 5);

    // rounds until each button was used by each kind of hand
    const did = { hit: 0, stand: 0, double: 0, hidden: 0, compared: 0 };
    const wrong = [];
    const t0 = Date.now();
    let reloaded = null;
    while (Date.now() - t0 < 80000) {
      const v = await view(room, "Ana");
      if (v.phase === "game_over") break;
      if (v.phase === "betting") {
        for (const p of [ana, beto]) {
          const m = mineOf(await view(room, p.name), p.name);
          if (m.outAt === 0 && m.bet === 0 && m.cards.length === 0) await bet(p.page, ...(m.chips >= 10 ? [5, 5] : ["all"])).catch(() => {});
        }
        await sleep(60);
        continue;
      }
      if (v.phase !== "playing") {
        await sleep(60);
        continue;
      }
      // the same table on the three screens, with the house's second card face down
      const diffs = await Promise.all([ana, beto, zeca].map((p) => differs(p.page, room, p.name, 1500)));
      const still = await view(room, "Ana");
      if (still.phase !== "playing" || still.round !== v.round) continue;
      did.compared++;
      for (const d of diffs) if (d) wrong.push(d);
      const houses = await Promise.all([ana, beto, zeca].map(async (p) => (await screen(p.page)).house));
      if (houses.every((h) => h.length === 2 && h[1] === "back")) did.hidden++;
      if (v.round === 1) await shot(zeca.page, "vinteum-assistindo-1536x730.png");
      if (v.round === 2 && !reloaded) {
        await beto.page.reload({ waitUntil: "domcontentloaded" });
        await waitSel(beto.page, "[data-v21-phase]", 20000);
        reloaded = { diff: await differs(beto.page, room, "Beto", 4000) };
      }
      const a = mineOf(await view(room, "Ana"), "Ana");
      if (!a.done && (await view(room, "Ana")).phase === "playing") {
        const low = count(a.cards).points < 17;
        await press(ana.page, `[data-v21-move="${low ? "hit" : "stand"}"]`).catch(() => {});
        await waitFor(async () => {
          const n = mineOf(await view(room, "Ana"), "Ana");
          return n.done || n.cards.length === a.cards.length + 1;
        }, 2500, "a jogada da Ana").catch((e) => wrong.push(String(e)));
        did[low ? "hit" : "stand"]++;
      }
      const vb = await view(room, "Beto");
      const b = mineOf(vb, "Beto");
      if (vb.phase === "playing" && !b.done && vb.canDouble) {
        await press(beto.page, '[data-v21-move="double"]').catch(() => {});
        await sleep(120);
        const n = mineOf(await view(room, "Beto"), "Beto");
        if (n.doubled && n.bet === 2 * b.bet && n.cards.length === 3 && n.done) did.double++;
      } else if (vb.phase === "playing" && !b.done) await press(beto.page, '[data-v21-move="stand"]').catch(() => {});
    }
    check(`as três telas iguais ao servidor em ${did.compared} momentos`, wrong.length === 0 && did.compared >= 3, wrong.slice(0, 2));
    check(`a segunda carta da banca virada nas três telas enquanto alguém joga (${did.hidden} vezes)`, did.hidden === did.compared);
    check(`mais uma (${did.hit}), parar (${did.stand}) e dobrar (${did.double}) pelos botões`, did.hit > 0 && did.stand > 0 && did.double > 0, did);
    check("recarregar no celular no meio da mão volta pra mesma mesa", !!reloaded && reloaded.diff === null, reloaded);
    const seen = early(await ana.page.evaluate(() => window.__v21));
    check(`nenhum resultado antes da última carta da banca (até ${seen.steps} passos)`, seen.bad.length === 0 && seen.steps >= 2, seen.bad.slice(0, 2));
    check("quem assiste não tem botão nenhum de jogo", (await exists(zeca.page, "[data-kit-watching]")) && !(await exists(zeca.page, "[data-v21-bet], [data-v21-move], [data-v21-me]")));

    // rematch, and one of them leaves without saying goodbye
    await waitFor(() => clickText(ana.page, /Voltar para a sala/), 10000, "o fim na tela da Ana");
    await waitSel(ana.page, "[data-kit-start]", 10000);
    // Zeca was only watching and may now sit down: two or three at the table, it doesn't matter
    await clickText(beto.page, /Voltar para a sala/);
    await sleep(500);
    await ana.page.click("[data-kit-start]");
    await waitFor(async () => (await view(room, "Ana")).phase === "betting", 8000, "a revanche");
    const re = await view(room, "Ana");
    check("a revanche mantém as 5 rodadas e começa com 100 fichas", re.gameNumber === 2 && re.rounds === 5 && re.players.every((p) => p.chips + p.bet === 100), re.players);
    await beto.close();
    await zeca.close();
    await bet(ana.page, "all").catch(() => {});
    const t1 = Date.now();
    await waitFor(async () => (await view(room, "Ana")).phase !== "betting", 5000, "a mesa andar sem o Beto").catch(() => {});
    const gone = await view(room, "Ana");
    check(`quem fechou o navegador aposta o mínimo e não segura a mesa (${Date.now() - t1} ms)`, gone.phase !== "betting" && mineOf(gone, "Beto").bet === 5 && !mineOf(gone, "Beto").connected, gone);
    for (const u of [ana, beto, zeca]) check(`${u.name}: nenhum erro no console`, complaints(u).length === 0, complaints(u).slice(0, 3));
  } finally {
    await Promise.all([ana.close(), beto.close(), zeca.close()]);
  }
}

/** The house with six cards, which the deck rarely deals: copies of its last card, taken away after measuring. */
async function longHouseHand(page, name) {
  const covered = await page.evaluate(() => {
    const hand = document.querySelector("[data-v21-house] .v21-hand");
    while (hand.children.length < 6) {
      const copy = hand.lastElementChild.cloneNode(true);
      copy.dataset.copy = "";
      hand.insertBefore(copy, hand.lastElementChild);
    }
    const box = hand.getBoundingClientRect();
    return [...document.querySelectorAll("[data-v21-house] .v21-label > *")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.right > box.left + 1 && r.left < box.right - 1 && r.bottom > box.top + 1 && r.top < box.bottom - 1;
    }).map((e) => `as cartas cobrem "${e.textContent}"`);
  });
  const { problems } = await measure(page);
  await shot(page, `vinteum-banca-cheia-${name}.png`);
  await page.evaluate(() => document.querySelectorAll("[data-copy]").forEach((e) => e.remove()));
  return [...covered, ...problems];
}

/** Everything that must be inside the screen, not on top of anything else, and clickable. */
const measure = (page) =>
  page.evaluate(() => {
    document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none"));
    const R = (el) => el.getBoundingClientRect();
    const problems = [];
    const over = document.documentElement.scrollWidth - window.innerWidth;
    if (over > 0) problems.push(`passa ${over}px pro lado`);
    const table = document.querySelector(".v21-table");
    const t = R(table);
    if (t.left < -1 || t.top < -1 || t.right > innerWidth + 1 || t.bottom > innerHeight + 1) problems.push("a mesa sai da tela");
    const inside = (el, box, what) => {
      const r = R(el);
      if (r.width === 0 && r.height === 0) return;
      if (r.left < box.left - 1 || r.top < box.top - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1) problems.push(`${what} fora do lugar ${[r.left - box.left, r.top - box.top, box.right - r.right, box.bottom - r.bottom].map(Math.round)}`);
    };
    const parts = [...document.querySelectorAll(".v21-house, .v21-seat, .v21-me")];
    parts.forEach((el) => inside(el, t, el.className));
    for (let i = 0; i < parts.length; i++)
      for (let j = i + 1; j < parts.length; j++) {
        const [a, b] = [R(parts[i]), R(parts[j])];
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) problems.push(`${parts[i].className} em cima de ${parts[j].className} (${Math.round(w)}x${Math.round(h)})`);
      }
    for (const box of parts) for (const el of box.querySelectorAll(".v21-card, .v21-total, .v21-spot, .v21-note, .v21-result, .v21-note-pill, .v21-clock, button")) inside(el, R(box), `${el.className || el.tagName} em ${box.className}`);
    const feed = document.querySelector(".v21-feed");
    if (feed && R(feed).width > 0) for (const c of document.querySelectorAll(".v21-house .v21-card, .v21-house .v21-total, .v21-seat")) if (R(c).right > R(feed).left && R(c).top < R(feed).bottom && R(c).bottom > R(feed).top && R(c).left < R(feed).right) problems.push(`as falas cobrem ${c.className}`);
    for (const el of document.querySelectorAll(".v21-note-pill, .v21-btn, .v21-total, .v21-seatchips")) if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") problems.push(`texto cortado: ${el.textContent}`);
    const buttons = [...document.querySelectorAll(".v21-me button")];
    let small = Infinity;
    for (const b of buttons) {
      const r = R(b);
      small = Math.min(small, r.width, r.height);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !b.contains(hit)) problems.push(`"${b.innerText}" coberto por ${hit?.className}`);
    }
    return { problems, buttons: buttons.length, small: Math.round(small), card: Math.round(R(document.querySelector(".v21-me .v21-card") ?? table).height) };
  });

async function layout({ browser }) {
  suite("Vinte e Um: 6 na mesa em cada tamanho de tela");
  const room = rid();
  const u = await person(browser, "Lia", DESKTOP);
  const { page } = u;
  const raws = [];
  let going = true;
  try {
    await page.goto(`${BASE}/vinteum/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(page, '[data-seat="Lia"]', 90000);
    const sit = async (name, i) => {
      const p = rawPlayer(room, "vinteum", name);
      raws[i] = p;
      // The Worker restarts when one of its files is edited: whoever fell comes back, like the page does.
      p.ws.on("close", () => going && setTimeout(() => going && sit(name, i).catch(() => {}), 400));
      await p.opened;
    };
    for (const [i, n] of ["MariaFernandaDosSantos", "Bia", "Caio", "Duda", "Enzo"].entries()) await sit(n, i);
    await waitFor(async () => (await view(room, "Lia")).players.length === 6, 10000, "as 6 pessoas");
    await page.click('[data-choice="Partida"] [data-option="12"]');
    await waitFor(async () => (await view(room, "Lia")).rounds === 12, 5000, "12 rodadas");
    // the other five play on their own, asking for cards until 17 (long hands on purpose)
    const others = (async () => {
      while (going) {
        for (const p of raws) {
          const m = p.view && mineOf(p.view, p.name);
          if (!m || m.outAt > 0) continue;
          if (p.ws.readyState !== 1) continue;
          if (p.view.phase === "betting" && m.bet === 0) p.send({ type: "bet", amount: 5 });
          else if (p.view.phase === "playing" && m.bet > 0 && !m.done) p.send({ type: count(m.cards).points < 17 ? "hit" : "stand" });
        }
        await sleep(70);
      }
    })();
    await page.click("[data-kit-start]");
    await waitSel(page, "[data-v21-betting]", 15000);
    for (const vp of VIEWPORTS) {
      const found = [];
      let info = {};
      for (let tries = 0; tries < 3; tries++) {
        await page.setViewport({ width: vp.w, height: vp.h });
        await waitSel(page, "[data-v21-betting]", 15000);
        await sleep(350);
        const betting = await measure(page);
        await shot(page, `vinteum-apostando-${vp.name}.png`);
        found.push(...betting.problems.map((x) => `apostando: ${x}`));
        await bet(page, 5);
        await waitFor(async () => (await screen(page)).phase !== "betting", 4000, "as cartas");
        await sleep(650);
        if (!(await exists(page, "[data-v21-move]"))) continue; // 21 right away: try again next round
        const playing = await measure(page);
        await shot(page, `vinteum-jogando-${vp.name}.png`);
        found.push(...playing.problems.map((x) => `jogando: ${x}`));
        info = { buttons: betting.buttons + playing.buttons, small: Math.min(betting.small, playing.small), card: playing.card };
        await press(page, '[data-v21-move="hit"]');
        await sleep(400);
        if (await exists(page, '[data-v21-move="stand"]:not([disabled])')) await press(page, '[data-v21-move="stand"]').catch(() => {});
        await page.waitForFunction(() => document.querySelector("[data-v21-outcome]")?.getAttribute("data-v21-outcome"), { timeout: 8000, polling: 40 });
        // at the test's speed the result comes before the last card has finished sliding in
        await sleep(400);
        const result = await measure(page);
        await shot(page, `vinteum-resultado-${vp.name}.png`);
        found.push(...result.problems.map((x) => `resultado: ${x}`));
        found.push(...(await longHouseHand(page, vp.name)).map((x) => `banca com 6 cartas: ${x}`));
        break;
      }
      check(`${vp.name}: tudo dentro da tela, nada coberto (${info.buttons} botões, o menor com ${info.small}px; minha carta com ${info.card}px)`, found.length === 0 && info.buttons === 10, found.slice(0, 6));
    }
    going = false;
    await others;
    check("nenhum erro no console", complaints(u).length === 0, complaints(u).slice(0, 3));
  } finally {
    going = false;
    for (const p of raws) p.close();
    await u.close();
  }
}

module.exports = async (ctx) => {
  for (const part of [solo, duo, layout]) {
    try {
      await part(ctx);
    } catch (e) {
      check(`${part.name} foi até o fim`, false, String(e?.stack ?? e).slice(0, 400));
    }
  }
};

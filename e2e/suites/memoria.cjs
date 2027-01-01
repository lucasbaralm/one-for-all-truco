// "memoria" suite: whole Memória matches THROUGH THE SCREEN, each person in their own Chrome, compared with what the server
// says at every step. It covers:
//   • the page of the game (against bots, with deck and size) and a match against bots until the end panel and the history;
//   • two people: only the current one flips, both see the same cards, a pair keeps the turn, a miss passes it;
//   • no page ever holds the face of a card that is down (watched all along, not only at the end);
//   • somebody watching, a reload in the middle, somebody dropping, the keyboard, rematch with the same settings;
//   • 48 cards and 6 players at the real screen sizes: nothing overflows and every card can be touched.
//   node e2e/run.cjs memoria

const { BASE, suite, check, newUser, waitSel, clickSel, sleep, shot, peek, waitFor } = require("../kit.cjs");

const VIEWPORTS = [[1536, 730], [1366, 633], [960, 945], [412, 780], [360, 650]];
const DESKTOP = { width: 1536, height: 730 };
const code = () => "M" + Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
const view = (room, name = "Olheiro") => peek(room, "memoria", name);
const soft = (p) => p.then(() => true, () => false);

const cards = (page) =>
  page.$$eval("[data-memoria-card]", (els) =>
    els.map((e) => ({ state: e.getAttribute("data-state"), live: e.hasAttribute("data-live"), face: e.querySelector("[data-memoria-face]")?.getAttribute("data-memoria-face") ?? null }))
  );
const phase = (page) => page.$eval("[data-kit-game]", (e) => e.getAttribute("data-phase")).catch(() => null);
const status = (page) => page.$eval("[data-kit-status]", (e) => e.textContent).catch(() => "");
const turnOf = (page) => page.$eval("[data-memoria-player][data-turn]", (e) => e.getAttribute("data-memoria-player")).catch(() => null);
const press = (page, text) =>
  page.evaluate((t) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes(t) && !x.disabled);
    b?.click();
    return !!b;
  }, text);

/** From now on this page takes note of any card that is down and still has its face (beyond the time it takes to turn). */
const watchLeaks = (page) =>
  page.evaluate(() => {
    window.__leaks = [];
    const since = new Map();
    setInterval(() => {
      document.querySelectorAll("[data-memoria-card]").forEach((e) => {
        const at = e.getAttribute("data-memoria-card");
        if (e.getAttribute("data-state") !== "down" || !e.querySelector("[data-memoria-face]")) return void since.delete(at);
        if (!since.has(at)) since.set(at, Date.now());
        else if (Date.now() - since.get(at) > 900) window.__leaks.push(at);
      });
    }, 60);
  });
const leaks = (page) => page.evaluate(() => window.__leaks);

/** My turn with nothing up; false = the match ended first. */
async function myTurn(u, ms = 40000) {
  let over = false;
  await waitFor(async () => {
    if ((await phase(u.page)) === "game_over") return (over = true);
    const cs = await cards(u.page);
    return (await turnOf(u.page)) === u.name && cs.some((c) => c.live) && cs.every((c) => c.state !== "up");
  }, ms, `a vez de ${u.name}`);
  return !over;
}
/** Clicks a card and waits for its face; `seen` learns it. */
async function turnUp(u, at, seen) {
  await u.page.click(`[data-memoria-card="${at}"]`);
  await waitFor(async () => (await cards(u.page))[at].face !== null, 6000, `a carta ${at} virar`);
  seen[at] = (await cards(u.page))[at].face;
}
const downOf = (cs) => cs.flatMap((c, i) => (c.state === "down" ? [i] : []));
const knownPair = (down, seen) => {
  for (const a of down) {
    const b = down.find((i) => i !== a && seen[a] !== undefined && seen[i] === seen[a]);
    if (b !== undefined) return [a, b];
  }
  return null;
};
/** One whole turn with a perfect memory. */
async function playTurn(u, seen) {
  const down = downOf(await cards(u.page));
  const pair = knownPair(down, seen);
  if (pair) {
    for (const at of pair) await turnUp(u, at, seen);
    return;
  }
  const fresh = down.filter((i) => seen[i] === undefined);
  await turnUp(u, fresh[0], seen);
  const match = down.find((i) => i !== fresh[0] && seen[i] === seen[fresh[0]]);
  await turnUp(u, match ?? fresh[1] ?? down.find((i) => i !== fresh[0]), seen);
}
/** Everything that is up on the screen, for `seen` (the others' turns). */
async function learn(page, seen) {
  (await cards(page)).forEach((c, i) => {
    if (c.state !== "down" && c.face !== null) seen[i] = c.face;
  });
}

/** The round badge of `next dev` sits over the bottom left corner: it is not part of the game. */
const hideBadge = (page) => page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none")));

async function layoutAt(page, [w, h], file) {
  await page.setViewport({ width: w, height: h });
  await sleep(900);
  await hideBadge(page);
  await shot(page, `memoria-${file}-${w}x${h}.png`);
  return page.evaluate(() => {
    const bad = [];
    const [W, H] = [innerWidth, innerHeight];
    if (document.documentElement.scrollWidth > W) bad.push(`rola pro lado: ${document.documentElement.scrollWidth}`);
    const els = [...document.querySelectorAll("[data-memoria-card]")];
    let small = Infinity;
    for (const e of els) {
      const r = e.getBoundingClientRect();
      small = Math.min(small, e.offsetWidth);
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) bad.push(`carta ${e.dataset.memoriaCard} fora da tela`);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!e.contains(hit)) bad.push(`carta ${e.dataset.memoriaCard} coberta por ${hit?.className}`);
    }
    for (const p of document.querySelectorAll("[data-memoria-player]")) {
      const r = p.getBoundingClientRect();
      if (r.left < 0 || r.right > W || r.bottom > H) bad.push(`jogador ${p.dataset.memoriaPlayer} fora da tela`);
    }
    return { bad: bad.slice(0, 5), cards: els.length, small };
  });
}

module.exports = async function memoriaSuite({ browser, stack }) {
  const [ana, bia, zeca] = await Promise.all(["Ana Mem", "Bia Mem", "Zeca Mem"].map((n) => newUser(browser, n, { viewport: DESKTOP })));
  const all = [ana, bia, zeca];
  try {
    suite("Memória: página do jogo e partida contra bots");
    await ana.page.goto(`${BASE}/lobby`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitSel(ana.page, 'a[href="/lobby/memoria"]', 60000);
    await ana.page.$eval('a[href="/lobby/memoria"]', (e) => e.scrollIntoView({ block: "center" }));
    await sleep(4200);
    await shot(ana.page, "memoria-menu.png");
    await ana.page.goto(`${BASE}/lobby/memoria`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitSel(ana.page, "[data-kit-playbots]", 60000);
    await sleep(1200);
    await hideBadge(ana.page);
    await shot(ana.page, "memoria-pagina-1536x730.png", { fullPage: true });
    await clickSel(ana.page, '[data-choice="Baralho"] [data-option="azulejos"]');
    await clickSel(ana.page, '[data-choice="Cartas na mesa"] [data-option="8"]');
    check("a amostra mostra o baralho escolhido", !!(await ana.page.$('[data-memoria-sample="azulejos"] svg')));
    await clickSel(ana.page, "[data-kit-playbots]");
    await waitSel(ana.page, "[data-memoria-card]", 90000);
    await watchLeaks(ana.page);
    const solo = new URL(ana.page.url()).pathname.split("/").pop();
    let v = await view(solo);
    check("a partida começa sozinha, com o baralho e o tamanho escolhidos", v.phase === "playing" && v.deck === "azulejos" && v.pairs === 8 && v.players.length === 2, [v.phase, v.deck, v.pairs]);
    check("16 cartas na tela, com nome pra quem ouve", (await cards(ana.page)).length === 16 && /^Carta 1[,:]/.test(await ana.page.$eval('[data-memoria-card="0"]', (e) => e.getAttribute("aria-label"))));

    const seen = {};
    // The keyboard: arrows walk, Enter flips.
    if (await myTurn(ana)) {
      const free = downOf(await cards(ana.page));
      const at = free.find((i) => free.includes(i + 1));
      const cols = await ana.page.$eval(".mem-grid", (e) => getComputedStyle(e).gridTemplateColumns.split(" ").length);
      await ana.page.focus(`[data-memoria-card="${at}"]`);
      const edge = (at + 1) % cols === 0;
      await ana.page.keyboard.press("ArrowRight");
      const to = edge ? at : at + 1;
      await ana.page.keyboard.press("Enter");
      check("as setas andam e o Enter vira", await soft(waitFor(async () => (await cards(ana.page))[to].state === "up", 4000, "virar pelo teclado")), { at, to });
      await learn(ana.page, seen);
      const other = downOf(await cards(ana.page))[0];
      await turnUp(ana, other, seen);
    }
    let shotDone = false;
    while (await myTurn(ana, 60000)) {
      await learn(ana.page, seen);
      await playTurn(ana, seen);
      if (!shotDone) await shot(ana.page, "memoria-solo-virando.png");
      shotDone = true;
    }
    await waitFor(() => ana.page.evaluate(() => document.body.textContent.includes("Jogar de novo")), 8000, "painel do fim");
    v = await view(solo);
    check("acabou com todos os pares levados", v.phase === "game_over" && v.standings.reduce((n, s) => n + s.pairs, 0) === 8, v.standings);
    await sleep(900);
    await shot(ana.page, "memoria-fim.png");
    const row = () => stack.mock.history.find((h) => h.room_id === `MEMORIA:${solo}`);
    check("foi para o histórico, com os pares de cada um", (await soft(waitFor(row, 6000, "linha do histórico"))) && row().players_summary.reduce((n, p) => n + p.score, 0) === 8, row());
    check("nenhuma carta virada para baixo guardou a figura na página", (await leaks(ana.page)).length === 0, await leaks(ana.page));
    await press(ana.page, "Jogar de novo");
    check("Jogar de novo começa outra na hora", await soft(waitFor(async () => { const n = await view(solo); return n.phase === "playing" && n.gameNumber === 2; }, 8000, "segunda partida")));
    check("e a tela mostra a mesa nova, igual à do servidor", await soft(waitFor(async () => {
      const [cs, n] = [await cards(ana.page), await view(solo)];
      return cs.length === 16 && cs.every((c, i) => (c.state === "taken") === (n.taken[i] !== null)) && cs.some((c) => c.state === "down");
    }, 5000, "mesa nova")));

    suite("Memória: duas pessoas");
    const room = code();
    await ana.page.goto(`${BASE}/memoria/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, "[data-kit-start]", 60000);
    await bia.page.goto(`${BASE}/memoria/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, `[data-seat="${bia.name}"]`, 60000);
    await clickSel(ana.page, '[data-choice="Baralho"] [data-option="comidas"]');
    await clickSel(ana.page, '[data-choice="Cartas na mesa"] [data-option="8"]');
    check("quem não é host vê as escolhas do host, sem poder mudar", await soft(waitFor(() => bia.page.evaluate(() => {
      const on = [...document.querySelectorAll("[data-choice] [data-option]")];
      return on.length === 2 && on.every((b) => b.disabled) && on.map((b) => b.dataset.option).join() === "comidas,8";
    }), 8000, "escolhas na tela da Bia")));
    await sleep(300);
    await shot(ana.page, "memoria-sala-1536x730.png");
    await ana.page.setViewport({ width: 412, height: 780 });
    await sleep(400);
    await shot(ana.page, "memoria-sala-412x780.png");
    await ana.page.setViewport(DESKTOP);
    await clickSel(ana.page, "[data-kit-start]");
    await Promise.all([ana, bia].map((u) => waitSel(u.page, "[data-memoria-card]")));
    await zeca.page.goto(`${BASE}/memoria/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(zeca.page, "[data-memoria-card]", 60000);
    await Promise.all(all.map((u) => watchLeaks(u.page)));
    check("quem chega depois só assiste", !!(await zeca.page.$("[data-kit-watching]")) && (await cards(zeca.page)).every((c) => !c.live));

    const known = {};
    const stageBox = () => ana.page.$eval(".mem-grid", (e) => getComputedStyle(e).getPropertyValue("--w"));
    const cardWidth = await stageBox();
    const who = async () => ((await turnOf(ana.page)) === ana.name ? [ana, bia] : [bia, ana]);
    let [now, rest] = await who();
    await myTurn(now);
    check("só quem está na vez tem cartas para virar", (await cards(now.page)).every((c) => c.live) && (await cards(rest.page)).every((c) => !c.live));
    await rest.page.click('[data-memoria-card="3"]');
    await zeca.page.click('[data-memoria-card="4"]');
    check("fora da vez o clique só avisa", await soft(waitFor(async () => /ainda não é a sua vez/.test(await status(rest.page)), 3000, "aviso")), await status(rest.page));
    check("e nada virou", (await view(room)).open.length === 0);

    await myTurn(now);
    await turnUp(now, 0, known);
    check("os três veem a mesma carta", await soft(waitFor(async () => (await Promise.all(all.map((u) => cards(u.page)))).every((cs) => cs[0].face === known[0] && cs.filter((c) => c.face !== null).length === 1), 3000, "a carta nas três telas")));

    // Until both a miss and a pair happened: the turn passes with one and stays with the other.
    let [missed, paired] = [false, false];
    let second = 1;
    for (let i = 0; i < 40 && !(missed && paired); i++) {
      if (i > 0) {
        [now, rest] = await who();
        if (!(await myTurn(now))) break;
        const down = downOf(await cards(now.page));
        const pair = knownPair(down, known);
        const first = pair ? pair[0] : (down.find((c) => known[c] === undefined) ?? down[0]);
        second = pair ? pair[1] : down.find((c) => c !== first && known[c] === undefined) ?? down.find((c) => c !== first);
        await turnUp(now, first, known);
        const match = down.find((c) => c !== first && known[c] === known[first]);
        if (match !== undefined) second = match;
        await turnUp(now, second, known);
        const isPair = known[first] === known[second];
        await waitFor(async () => (await cards(now.page)).every((c) => c.state !== "up"), 5000, "a mesa assentar");
        const after = await who();
        if (isPair && !paired) paired = check("par: fica com quem achou, que joga de novo", after[0] === now && (await cards(rest.page))[first].state === "taken");
        if (!isPair && !missed) missed = check("erro: as cartas voltam e a vez passa", after[0] === rest && (await cards(rest.page))[first].state === "down");
      } else {
        await turnUp(now, second, known);
        await waitFor(async () => (await cards(now.page)).every((c) => c.state !== "up"), 5000, "a mesa assentar");
      }
    }
    check("as cartas não mudam de tamanho no meio da partida", (await stageBox()) === cardWidth, [cardWidth, await stageBox()]);
    check("aconteceram um par e um erro", missed && paired, { missed, paired });

    suite("Memória: recarregar, cair e voltar");
    const before = await view(room);
    for (const [w, h] of [[412, 780], [1366, 633]]) {
      await ana.page.setViewport({ width: w, height: h });
      await sleep(700);
      await hideBadge(ana.page);
      await shot(ana.page, `memoria-meio-${w}x${h}.png`);
    }
    await ana.page.setViewport(DESKTOP);
    await ana.page.reload({ waitUntil: "domcontentloaded" });
    await waitSel(ana.page, "[data-memoria-card]", 30000);
    await watchLeaks(ana.page);
    const mesa = (await cards(ana.page)).map((c) => c.state === "taken");
    check("recarregar volta para a mesma mesa", before.taken.every((t, i) => t === null || mesa[i]), before.taken);
    await bia.page.goto("about:blank");
    check("a outra tela mostra quem caiu", await soft(waitSel(ana.page, `[data-memoria-player="${bia.name}"] [aria-label="desconectado"]`, 8000)));
    check("e a vez de quem caiu é pulada", await soft(myTurn(ana, 12000)));
    await bia.page.goto(`${BASE}/memoria/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(bia.page, "[data-memoria-card]", 30000);
    await watchLeaks(bia.page);
    check("quem caiu volta para o seu lugar", await soft(waitFor(async () => (await view(room)).players.every((p) => p.connected), 8000, "Bia de volta")) && !(await bia.page.$("[data-kit-watching]")));

    for (let i = 0; i < 40 && (await phase(ana.page)) !== "game_over"; i++) {
      const [u] = await who();
      if (!(await myTurn(u))) break;
      await playTurn(u, known).catch(() => {}); // the time may run out between two clicks: the next turn goes on
    }
    v = await view(room);
    check("a partida das duas chega ao fim", v.phase === "game_over" && v.standings.reduce((n, s) => n + s.pairs, 0) === 8, v.phase);
    const won = v.winnerId;
    const says = async (u) => u.page.evaluate(() => document.body.textContent);
    await sleep(500);
    check("cada uma lê o seu resultado", (await says(won === ana.name ? ana : bia)).includes("Você venceu!") && (await says(won === ana.name ? bia : ana)).includes("Você ficou em 2º lugar") && (await says(zeca)).includes(`${won} venceu`));
    for (const u of all) check(`${u.name}: nenhuma figura escondida na página`, (await leaks(u.page)).length === 0, await leaks(u.page));
    await press(bia.page, "Voltar para a sala");
    await waitSel(ana.page, "[data-kit-start]", 10000);
    check("a sala volta com o mesmo baralho e tamanho", await ana.page.evaluate(() => [...document.querySelectorAll('[data-choice] [aria-pressed="true"]')].map((b) => b.dataset.option).join() === "comidas,8"));

    suite("Memória: 48 cartas e 6 na mesa, em cada tela");
    // Zeca was watching: with the room back in the lobby there is a seat for him too.
    await waitSel(ana.page, `[data-seat="${zeca.name}"]`, 15000).catch(() => {});
    await clickSel(ana.page, '[data-choice="Cartas na mesa"] [data-option="24"]');
    for (let i = (await view(room)).players.length; i < 6; i++) {
      await clickSel(ana.page, "[data-kit-addbot]");
      await waitFor(async () => (await view(room)).players.length === i + 1, 5000, "o bot entrar");
    }
    await clickSel(ana.page, "[data-kit-start]");
    await waitFor(async () => (await cards(ana.page)).length === 48, 15000, "48 cartas");
    await sleep(1500);
    for (const size of VIEWPORTS) {
      const r = await layoutAt(ana.page, size, "mesa48");
      check(`${size.join("x")}: 48 cartas na tela e clicáveis (a menor com ${r.small}px)`, r.bad.length === 0 && r.cards === 48 && r.small >= 40, r);
    }
    await ana.page.setViewport(DESKTOP);
    for (const u of all) {
      const errors = u.errors.filter((e) => !/WebSocket|favicon|404|Failed to load resource/.test(e));
      check(`${u.name}: nenhum erro no console`, errors.length === 0, errors.slice(0, 3));
    }
  } finally {
    await Promise.all(all.map((u) => u.close()));
  }
};

// "botao" suite: Futebol de Botão THROUGH THE SCREEN, with real mouse and finger drags (pull a button back, let go). It covers:
//   • the game page (goals, level) and a whole match against the bot, down to the match_history row and the rematch;
//   • two people, one lying down on a computer and one standing up on a phone: each attacks to the right (or up), a flick by one moves
//     the same button on both screens, and both end on the table the server has;
//   • what must do nothing: out of turn, the rival's button, bringing the finger back; the touches left;
//   • the result kept secret until the ball goes in on the screen, the goal, the end panel only after it;
//   • nobody scoring: the turns left, the golden goal and the draw, on the screen and in the history;
//   • a reload in the middle of a flick, a flick with the tab in the background, a watcher, the settings only for the host;
//   • the layout at real usable screen sizes, with every button of mine within reach (PNGs in e2e/out/).
//   node e2e/run.cjs botao

const path = require("path");
const { ROOT, BASE, suite, check, say, newUser, rawPlayer, waitSel, clickSel, sleep, shot, peek, waitFor } = require("../kit.cjs");

const SIZES = [[1536, 730], [1366, 633], [960, 945], [412, 780], [360, 650]];
const DESKTOP = { width: 1536, height: 730 };
const PHONE = { width: 412, height: 780, hasTouch: true };

/** The game's own physics and bot, to choose flicks and know where things should be on the screen. */
function loadLib() {
  const out = require("esbuild").buildSync({
    stdin: { contents: ["physics", "aim", "bot", "engine"].map((f) => `export * from "./src/lib/botao/${f}";`).join("\n"), resolveDir: ROOT, loader: "ts" },
    bundle: true, write: false, format: "cjs", platform: "node", alias: { "@": path.join(ROOT, "src") },
  });
  const m = { exports: {} };
  new Function("module", "exports", "require", out.outputFiles[0].text)(m, m.exports, require);
  return m.exports;
}
const lib = loadLib();

const rid = () => "B" + Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 4).toUpperCase().padEnd(4, "X");
const view = (room, tries = 4) => peek(room, "botao", "Olheiro", 2500).catch((e) => (tries > 1 ? sleep(400).then(() => view(room, tries - 1)) : Promise.reject(e)));
const soft = (p) => p.then(() => true, () => false);
const attr = (page, sel, name) => page.$eval(sel, (e, n) => e.getAttribute(n), name).catch(() => null);
const textOf = (page, sel) => page.$eval(sel, (e) => e.textContent).catch(() => "");
const phaseOf = (page) => attr(page, '[data-kit-game="botao"]', "data-phase");
const canFlick = (page) => attr(page, "[data-botao-pitch]", "data-can-flick").then((v) => v === "true");
const isMoving = (page) => attr(page, ".botao-layout", "data-moving").then((v) => v === "true");
const lookOf = (page) => page.$eval("[data-botao-pitch]", (e) => ({ side: e.dataset.side, standing: e.dataset.botaoPitch === "standing" }));
const goalsOn = (page) => page.$$eval("[data-botao-goals]", (els) => els.map((e) => Number(e.dataset.botaoGoals)));
const sideOfPlayer = (s, name) => s.players.find((p) => p.name === name)?.side;
/** What isn't a bug of the page: the call that wakes the room server up gets a 404, and a dropped connection reconnects by itself. */
const realErrors = (u) => u.errors.filter((e) => !/Failed to load resource|WebSocket|favicon/.test(e));
const near = (a, b, d) => Math.hypot(a.x - b.x, a.y - b.y) <= d;

/** Everything drawn, brought back to the pitch: [10 buttons, ball]. */
async function drawn(page) {
  const [look, spots] = await Promise.all([
    lookOf(page),
    page.$$eval("[data-botao-button], [data-botao-ball]", (els) => els.map((e) => e.getAttribute("transform").match(/-?[\d.]+/g).map(Number))),
  ]);
  return spots.map(([x, y]) => lib.toPitch({ x, y }, look));
}
const sameTable = (spots, table) => [...table.buttons, table.ball].every((p, i) => near(p, spots[i], 1));
/** Is this screen, at rest, showing the table the server has? */
const settled = async (page, room) => !(await isMoving(page)) && sameTable(await drawn(page), (await view(room)).table);

/** Where a button is in pixels, how many pixels a unit of the pitch is, and what is on top of it. */
const spotOf = (page, button) =>
  page.evaluate((i) => {
    const svg = document.querySelector("[data-botao-pitch]");
    const m = document.querySelector(`[data-botao-button="${i}"]`).getScreenCTM();
    return { x: m.e, y: m.f, scale: svg.getScreenCTM().a, free: svg.contains(document.elementFromPoint(m.e, m.f)) };
  }, button);

/** One finger on the glass (this Puppeteer only knows how to tap). `at` = null lifts it. */
async function touch(page, type, at) {
  page.__cdp ??= await page.target().createCDPSession();
  await page.__cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
}

/** Pulls `button` back as a person would: with the mouse, or with a finger on the phone. `v` = the speed wanted, on the pitch; `then` runs before letting go. */
async function drag(page, button, v, { cancel = false, then } = {}) {
  const [look, spot] = await Promise.all([lookOf(page), spotOf(page, button)]);
  const speed = Math.hypot(v.vx, v.vy);
  const dir = lib.turn({ x: -v.vx / speed, y: -v.vy / speed }, look);
  const vp = page.viewport();
  const far = { x: spot.x + dir.x, y: spot.y + dir.y };
  const full = lib.fullPull((lib.roomToEdge(spot, far, vp.width, vp.height) - 10) / spot.scale);
  const power = Math.max(0.02, Math.min(1, (speed - 120) / (lib.MAX_SPEED - 120)));
  const px = (24 + (full - 24) * power) * spot.scale;
  const finger = page.viewport().hasTouch;
  const go = async (x, y) => {
    if (!finger) return page.mouse.move(x, y, { steps: 4 });
    for (const k of [0.4, 1]) await touch(page, "touchMove", { x: spot.x + (x - spot.x) * k, y: spot.y + (y - spot.y) * k });
  };
  if (finger) await touch(page, "touchStart", spot);
  else {
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
  }
  await go(spot.x + dir.x * px, spot.y + dir.y * px);
  if (then) await then();
  if (cancel) await go(spot.x + 2, spot.y + 1);
  if (finger) await touch(page, "touchEnd", null);
  else await page.mouse.up();
}

/** A flick for whoever has the turn that touches the ball, scores nothing and leaves time to look at it. */
function calm(s) {
  const base = s.turn === "home" ? 0 : 5;
  for (let speed = 500; speed <= 1400; speed += 150) {
    for (let n = 0; n < 5; n++) {
      const from = s.table.buttons[base + n];
      const [dx, dy] = [s.table.ball.x - from.x, s.table.ball.y - from.y];
      const d = Math.hypot(dx, dy) || 1;
      const f = lib.tidyFlick(base + n, (dx / d) * speed, (dy / d) * speed);
      const r = lib.playFlick(s.table, f);
      if (r.first === "ball" && !r.goal && r.ms > 700) return { ...f, r };
    }
  }
  return null;
}
const best = (s) => lib.chooseFlick(s.table, s.turn, s.touches, "hard", Math.random);

/** Watches a page from the inside, many times a second: what was on the screen together with what. */
const spy = (page) =>
  page.evaluate(() => {
    const log = (window.__botao = { cheers: 0, early: 0, moved: 0, maxGoals: 0 });
    let was = false;
    clearInterval(window.__botaoTimer);
    window.__botaoTimer = setInterval(() => {
      const moving = document.querySelector(".botao-layout")?.dataset.moving === "true";
      const cheer = !!document.querySelector("[data-botao-cheer]");
      if (cheer && !was) log.cheers++;
      was = cheer;
      if (moving) log.moved++;
      if (moving && [...document.querySelectorAll("button")].some((b) => /Jogar de novo|Voltar para a sala/.test(b.textContent))) log.early++;
    }, 25);
  });
const spied = (page) => page.evaluate(() => window.__botao);

async function layoutAt(page, [w, h], tag, room) {
  await page.setViewport({ width: w, height: h, hasTouch: page.viewport().hasTouch });
  // The page's background takes 0.7 s to follow a new height (transition-all).
  await sleep(1000);
  const s = await view(room);
  const look = await lookOf(page);
  const m = await page.evaluate(() => {
    const doc = document.documentElement;
    const box = document.querySelector(".botao-field").getBoundingClientRect();
    const svg = document.querySelector("[data-botao-pitch]");
    const scale = svg.getScreenCTM().a;
    const vb = svg.viewBox.baseVal;
    const mine = [...document.querySelectorAll('[data-botao-button][data-mine="true"]')].map((g) => {
      const c = g.getScreenCTM();
      return c.e > 0 && c.f > 0 && c.e < innerWidth && c.f < innerHeight && svg.contains(document.elementFromPoint(c.e, c.f));
    });
    const cards = [...document.querySelectorAll("[data-botao-card], .botao-info")].map((e) => e.getBoundingClientRect());
    const covered = cards.some((c) => c.right > box.left + 1 && c.left < box.right - 1 && c.bottom > box.top + 1 && c.top < box.bottom - 1);
    const cut = [...document.querySelectorAll("[data-botao-card] p:first-child")].some((p) => p.getBoundingClientRect().width < 30);
    return { over: Math.max(doc.scrollWidth - innerWidth, doc.scrollHeight - innerHeight), scale, long: Math.round(Math.max(vb.width, vb.height) * scale), mine, covered, cut, bottom: Math.round(innerHeight - box.bottom) };
  });
  await shot(page, `botao-${tag}-${w}x${h}.png`);
  check(`${tag} ${w}x${h}: nada sobra pra fora`, m.over <= 0, JSON.stringify(m));
  check(`${tag} ${w}x${h}: meus 5 botões estão ao alcance`, m.mine.length === 5 && m.mine.every(Boolean), JSON.stringify(m.mine));
  check(`${tag} ${w}x${h}: placar fora do campo e nomes legíveis`, !m.covered && !m.cut, JSON.stringify(m));
  check(`${tag} ${w}x${h}: campo ${look.standing ? "em pé" : "deitado"}, ${m.long}px de comprido, botão de ${Math.round(54 * m.scale)}px`, look.standing === (w < h * 0.8) && 54 * m.scale >= 20, JSON.stringify(m));
  const spots = await drawn(page);
  check(`${tag} ${w}x${h}: as peças continuam no lugar`, (await isMoving(page)) || (await view(room)).eventSeq !== s.eventSeq || sameTable(spots, s.table));
}

/** Plays every turn of `name` with the hard bot's choices until `stop` says so. */
async function playOn(page, name, room, stop, ms = 150000) {
  const t0 = Date.now();
  let flicks = 0;
  while (Date.now() - t0 < ms) {
    if (await stop()) return flicks;
    if (await canFlick(page)) {
      const s = await view(room);
      if (s.phase === "playing" && s.turn === sideOfPlayer(s, name)) {
        const f = best(s);
        await drag(page, f.button, f);
        flicks++;
        await soft(waitFor(async () => (await view(room)).eventSeq !== s.eventSeq, 1500, "o servidor receber"));
      }
    }
    await sleep(60);
  }
  throw new Error(`a partida não acabou em ${ms / 1000}s`);
}

async function solo({ stack, browser }) {
  say("• contra o bot, da página do jogo ao histórico");
  const u = await newUser(browser, "Ana", { viewport: DESKTOP });
  const { page } = u;
  try {
    await page.goto(`${BASE}/lobby/botao`, { waitUntil: "domcontentloaded" });
    await waitSel(page, "[data-kit-playbots]", 60000);
    await sleep(600);
    await shot(page, "botao-pagina.png");
    await clickSel(page, '[data-option="1"]');
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Fácil/.test(b.textContent))?.click());
    await clickSel(page, "[data-kit-playbots]");
    await waitSel(page, "[data-botao-pitch]", 60000);
    const room = new URL(page.url()).pathname.split("/").pop().toUpperCase();
    const s = await view(room);
    check("a página do jogo monta a partida contra o bot, com os gols escolhidos", s.phase === "playing" && s.target === 1 && s.players.some((p) => p.bot === "easy"), JSON.stringify([s.phase, s.target, s.players]));
    await spy(page);
    const flicks = await playOn(page, "Ana", room, async () => (await phaseOf(page)) === "game_over");
    await waitFor(() => page.evaluate(() => [...document.querySelectorAll("button")].some((b) => /Jogar de novo/.test(b.textContent))), 15000, "o painel do fim");
    const log = await spied(page);
    const end = await view(room);
    const goals = end.players.reduce((n, p) => n + p.goals, 0);
    check(`partida inteira com o mouse (${flicks} petelecos meus)`, flicks > 0 && end.phase === "game_over" && goals === 1, JSON.stringify(end.players));
    check("o gol foi comemorado, e o painel do fim esperou a bola entrar", log.cheers === 1 && log.early === 0 && log.moved > 5, JSON.stringify(log));
    await sleep(500);
    await shot(page, "botao-fim.png");
    const rowOf = () => stack.mock.history.filter((r) => r.room_id === `BOTAO:${room}`);
    await waitFor(() => rowOf().length > 0, 8000, "a linha do histórico");
    const winner = end.players.find((p) => p.id === end.winnerId);
    check("histórico: uma linha, com o vencedor e os gols", rowOf().length === 1 && rowOf()[0].winner_name === winner.name && rowOf()[0].players_summary.map((p) => p.score).join() === "1,0", JSON.stringify(rowOf()));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Jogar de novo/.test(b.textContent)).click());
    await waitFor(async () => (await view(room)).gameNumber === 2, 15000, "a segunda partida");
    await waitFor(async () => (await phaseOf(page)) === "playing", 15000, "a tela voltar");
    check("jogar de novo: outra partida, placar zerado", (await goalsOn(page)).join() === "0,0");
    check("sem erros no console", realErrors(u).length === 0, realErrors(u).slice(0, 3).join(" | "));
  } finally {
    await u.close();
  }
}

async function duo({ stack, browser }) {
  say("• duas pessoas e quem assiste");
  const room = rid();
  const [ana, bia, zeca] = await Promise.all([newUser(browser, "Ana", { viewport: DESKTOP }), newUser(browser, "Bia", { viewport: PHONE }), newUser(browser, "Zeca", { viewport: DESKTOP })]);
  const users = [ana, bia, zeca];
  try {
    await ana.page.goto(`${BASE}/botao/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, "[data-kit-lobby]", 60000);
    await bia.page.goto(`${BASE}/botao/${room}`, { waitUntil: "domcontentloaded" });
    await waitFor(async () => (await view(room)).players.length === 2, 30000, "as duas no saguão");
    await clickSel(ana.page, '[data-kit-lobby] [data-option="5"]');
    await waitFor(async () => (await view(room)).target === 5, 5000, "5 gols");
    check("o combinado aparece pra convidada, que não pode mudar", (await bia.page.$('[data-kit-lobby] button[data-option]:not([disabled])')) === null);
    await sleep(300);
    await Promise.all([shot(ana.page, "botao-saguao.png"), shot(bia.page, "botao-saguao-celular.png")]);
    await clickSel(ana.page, '[data-kit-lobby] [data-option="1"]');
    await waitFor(async () => (await view(room)).target === 1, 5000, "1 gol");
    await clickSel(ana.page, "[data-kit-start]");
    await Promise.all([ana, bia].map((u) => waitSel(u.page, "[data-botao-pitch]", 30000)));
    await zeca.page.goto(`${BASE}/botao/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(zeca.page, "[data-botao-pitch]", 60000);
    check("quem chega depois assiste", (await zeca.page.$("[data-kit-watching]")) !== null && !(await canFlick(zeca.page)));

    const looks = await Promise.all(users.map((u) => lookOf(u.page)));
    check("deitado no computador, em pé no celular, cada um no seu lado", !looks[0].standing && looks[1].standing && looks[0].side !== looks[1].side, JSON.stringify(looks));
    const keeper = (page, s) => page.$eval(`[data-botao-keeper="${s}"]`, (e) => e.getScreenCTM()).catch(() => null).then(() => page.$eval(`[data-botao-keeper="${s}"]`, (e) => { const m = e.getScreenCTM(); return { x: m.e, y: m.f }; }));
    const mineRival = async (u, l) => [await keeper(u.page, l.side), await keeper(u.page, l.side === "home" ? "away" : "home")];
    const [am, ar] = await mineRival(ana, looks[0]);
    const [bm, br] = await mineRival(bia, looks[1]);
    check("cada um ataca pra direita (deitado) ou pra cima (em pé)", am.x < ar.x && bm.y > br.y, JSON.stringify([am, ar, bm, br]));

    /** Waits until somebody can play with time to spare and says who. */
    const turn = async () => {
      let found = null;
      await waitFor(async () => {
        for (const u of [ana, bia]) if (await canFlick(u.page)) found = u;
        return !!found;
      }, 15000, "a vez de alguém");
      return { on: found, off: found === ana ? bia : ana, s: await view(room) };
    };

    // What does nothing: the finger coming back, the other person's drag, the rival's button.
    let t = await turn();
    let f = calm(t.s);
    await drag(t.on.page, f.button, f, { cancel: true, then: () => shot(t.on.page, "botao-mira.png") });
    await drag(t.off.page, sideOfPlayer(t.s, t.off.name) === "home" ? 2 : 7, { vx: 900, vy: 0 });
    await drag(zeca.page, 2, { vx: 900, vy: 0 });
    await drag(t.on.page, t.s.turn === "home" ? 9 : 4, { vx: 900, vy: 0 });
    await sleep(300);
    check("voltar o dedo, jogar fora da vez, assistir ou puxar o botão do rival: nada acontece", (await view(room)).replay === null, JSON.stringify((await view(room)).replay));

    // One flick, seen by everybody.
    t = await turn();
    f = calm(t.s);
    const before = t.s;
    await Promise.all(users.map((u) => spy(u.page)));
    let aim = null;
    await drag(t.on.page, f.button, f, { then: async () => {
      aim = await t.on.page.$eval("[data-botao-aim]", (e) => ({ power: Number(e.dataset.botaoAim), hits: e.dataset.hits })).catch(() => null);
      await shot(t.on.page, `botao-mira-${t.on === bia ? "celular" : "computador"}.png`);
    } });
    check("a mira mostra a força e que vai tocar na bola", !!aim && aim.power > 10 && aim.hits === "ball", JSON.stringify(aim));
    await waitFor(async () => (await view(room)).replay !== null, 5000, "o peteleco chegar");
    const after = await view(room);
    const sent = after.replay.flick;
    const angle = Math.abs(Math.atan2(sent.vy, sent.vx) - Math.atan2(f.vy, f.vx));
    check("o botão certo, na direção oposta à puxada, com a força puxada", sent.button === f.button && Math.min(angle, 2 * Math.PI - angle) < 0.05 && Math.abs(Math.hypot(sent.vx, sent.vy) - Math.hypot(f.vx, f.vy)) < 60, JSON.stringify([f, sent]));
    await Promise.all(users.map((u) => waitFor(() => settled(u.page, room), 12000, `${u.name} ver a mesa parada`)));
    const moved = !near(before.table.buttons[f.button], after.table.buttons[f.button], 5);
    const logs = await Promise.all(users.map((u) => spied(u.page)));
    check("o mesmo botão andou nas três telas, e todas pararam na mesa do servidor", moved && logs.every((l) => l.moved > 3), JSON.stringify(logs));

    // The touches left.
    const now = await view(room);
    if (now.touches > 0) {
      const page = t.on.page;
      check("tocou na bola: segue na vez, com um toque a menos", now.turn === before.turn && (await waitFor(async () => (await attr(page, `[data-botao-card="${now.turn}"] [data-botao-touches]`, "data-botao-touches")) === String(3 - now.touches), 4000, "os toques").then(() => true, () => false)), JSON.stringify(now.touches));
    } else check("tocou na bola: segue na vez", false, JSON.stringify([now.turn, before.turn, now.events]));

    // A flick that happens while the tab is in the background: no animation frames there, but it must not get stuck.
    t = await turn();
    f = calm(t.s) ?? best(t.s);
    const front = await zeca.ctx.newPage();
    await front.bringToFront();
    const hidden = await zeca.page.evaluate(() => document.hidden);
    await drag(t.on.page, f.button, f);
    await waitFor(async () => (await view(room)).replay.no > t.s.replay.no, 5000, "o peteleco com a aba escondida");
    const caught = await soft(waitFor(() => settled(zeca.page, room), 9000, "a aba escondida terminar o lance"));
    check("aba escondida: o lance termina e a tela não trava", hidden && caught, JSON.stringify([hidden, caught]));
    await front.close();
    await zeca.page.bringToFront();

    // A reload while everything moves: straight to the final table.
    t = await turn();
    f = calm(t.s) ?? best(t.s);
    await drag(t.on.page, f.button, f);
    await waitFor(async () => (await view(room)).replay.no > t.s.replay.no, 5000, "o peteleco da recarga");
    await t.off.page.reload({ waitUntil: "domcontentloaded" });
    await waitSel(t.off.page, "[data-botao-pitch]", 60000);
    await spy(t.off.page);
    await waitFor(() => settled(t.off.page, room), 12000, "a mesa depois da recarga");
    check("recarregar no meio do lance: volta com a mesa final", true);

    // To the end: each one plays through their own screen.
    const over = async () => (await view(room)).phase === "game_over";
    await Promise.all(users.map((u) => spy(u.page)));
    await Promise.all([playOn(ana.page, "Ana", room, over), playOn(bia.page, "Bia", room, over)]);
    await soft(waitFor(async () => (await ana.page.$("[data-botao-cheer]")) !== null, 3000, "a comemoração"));
    await Promise.all(users.map((u) => shot(u.page, `botao-gol-${u.name.toLowerCase()}.png`)));
    await waitFor(() => ana.page.evaluate(() => [...document.querySelectorAll("button")].some((b) => /Voltar para a sala/.test(b.textContent))), 15000, "o painel do fim");
    await sleep(600);
    const end = await view(room);
    const [la, lb, lz] = await Promise.all(users.map((u) => spied(u.page)));
    check("gol comemorado nas três telas antes do painel", [la, lb, lz].every((l) => l.cheers === 1 && l.early === 0), JSON.stringify([la, lb, lz]));
    const winner = end.players.find((p) => p.id === end.winnerId);
    const loser = end.players.find((p) => p.id !== end.winnerId);
    const headline = await Promise.all([ana, bia].map((u) => textOf(u.page, "body")));
    check("cada um vê o próprio resultado", new RegExp(winner.name).test(headline[0]) && new RegExp(winner.name).test(headline[1]), "");
    await Promise.all([shot(ana.page, "botao-fim-2.png"), shot(bia.page, "botao-fim-celular.png")]);
    const row = () => stack.mock.history.filter((r) => r.room_id === `BOTAO:${room}`);
    await waitFor(() => row().length > 0, 8000, "a linha do histórico");
    check("histórico com os dois", row().length === 1 && row()[0].winner_name === winner.name && row()[0].players_summary.map((p) => p.name).join() === [winner.name, loser.name].join(), JSON.stringify(row()));

    // Rematch: back to the lobby, then the layouts on a new match.
    await ana.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Voltar para a sala/.test(b.textContent)).click());
    await waitSel(ana.page, "[data-kit-lobby]", 10000);
    await waitFor(async () => (await view(room)).players.length === 2, 10000, "as duas de volta");
    await waitFor(() => ana.page.$eval("[data-kit-start]", (e) => !e.disabled), 8000, "poder começar");
    await clickSel(ana.page, "[data-kit-start]");
    await waitFor(async () => (await phaseOf(ana.page)) === "playing" && (await phaseOf(bia.page)) === "playing", 15000, "a revanche");
    check("revanche: segunda partida com as mesmas pessoas", (await view(room)).gameNumber === 2);
    for (const size of SIZES) {
      await layoutAt(ana.page, size, "ana", room);
      await layoutAt(bia.page, size, "bia", room);
    }
    for (const u of users) check(`${u.name}: sem erros no console`, realErrors(u).length === 0, realErrors(u).slice(0, 3).join(" | "));
  } finally {
    await Promise.all(users.map((u) => u.close()));
  }
}

/** Nobody scores: 80 turns of tiny flicks sent straight to the server (the same people, in another tab), watched on Ana's screen. */
async function noGoals({ stack, browser }) {
  say("• ninguém faz gol: últimas vezes, gol de ouro e empate");
  const room = rid();
  const ana = await newUser(browser, "Ana", { viewport: DESKTOP });
  const raws = [];
  try {
    await ana.page.goto(`${BASE}/botao/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, "[data-kit-lobby]", 60000);
    for (const name of ["Ana", "Bia"]) raws.push(rawPlayer(room, "botao", name));
    await waitFor(() => raws.every((p) => p.view?.players.length === 2), 15000, "os dois na sala");
    raws[0].send({ type: "start" });
    await waitFor(() => raws[0].view.phase === "playing", 8000, "a partida");
    const seen = {};
    const t0 = Date.now();
    while (raws[0].view.phase === "playing" && Date.now() - t0 < 90000) {
      const s = raws[0].view;
      const back = s.turn === "home" ? -1 : 1;
      raws.find((p) => sideOfPlayer(s, p.name) === s.turn).send({ type: "flick", button: s.turn === "home" ? 0 : 5, vx: 90 * back * (s.turnNo % 4 < 2 ? 1 : -1), vy: 0 });
      await soft(waitFor(() => raws[0].view.eventSeq !== s.eventSeq, 600, "a vez passar"));
      if (raws[0].view.turnNo === 56 && !seen.left) {
        await waitFor(async () => (seen.left = await textOf(ana.page, "[data-botao-left]")), 3000, "as vezes que faltam");
        await shot(ana.page, "botao-ultimas-vezes.png");
      }
      if (raws[0].view.turnNo === 62 && !seen.golden) {
        await waitFor(async () => /Gol de ouro/.test((seen.golden = await textOf(ana.page, "[data-botao-target]"))), 3000, "o gol de ouro");
        await shot(ana.page, "botao-gol-de-ouro.png");
      }
    }
    check("perto do limite a tela conta as vezes, e depois avisa o gol de ouro", /Faltam \d+ vezes/.test(seen.left ?? "") && /Gol de ouro/.test(seen.golden ?? ""), JSON.stringify(seen));
    await waitFor(() => ana.page.evaluate(() => /Empate!/.test(document.body.textContent) && [...document.querySelectorAll("button")].some((b) => /Voltar para a sala/.test(b.textContent))), 10000, "o painel do empate");
    await sleep(500);
    await shot(ana.page, "botao-empate.png");
    const rows = () => stack.mock.history.filter((r) => r.room_id === `BOTAO:${room}`);
    await waitFor(() => rows().length > 0, 8000, "a linha do histórico");
    check("empate: painel e histórico sem vencedor", raws[0].view.winnerId === null && rows().length === 1 && rows()[0].winner_name === "Empate", JSON.stringify(rows()));
  } finally {
    for (const p of raws) p.close();
    await ana.close();
  }
}

module.exports = async (ctx) => {
  suite("botao");
  await solo(ctx);
  await duo(ctx);
  await noGoals(ctx);
};

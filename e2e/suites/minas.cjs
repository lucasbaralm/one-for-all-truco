// "minas" suite: Campo Minado (versus) THROUGH THE SCREEN, with a small solver that plays by reading only what is drawn. It covers:
//   • the game page (field, bots, level) and a whole match against bots, won or lost, down to the match_history row;
//   • two people racing on the same field: the same clearing, each one only their own squares, the others' percentages;
//   • flags (right button, F key, long press, the switch on phones), a number with its flags opening around;
//   • stepping on a mine (overlay, nothing can be touched), a reload in the middle, a watcher, the settings and the rematch;
//   • the biggest field with 6 people at real usable screen sizes (PNGs in e2e/out/).
//   node e2e/run.cjs minas

const { BASE, suite, check, newUser, waitSel, clickSel, sleep, shot, peek, waitFor } = require("../kit.cjs");

const SIZES = [[1536, 730], [1366, 633], [960, 945], [412, 780], [360, 650]];
const DESKTOP = { width: 1536, height: 730 };
const MINES = { small: 12, medium: 26, large: 44 };
const COLS = { small: 9, medium: 12, large: 16 };

const rid = () => "M" + Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 4).toUpperCase().padEnd(4, "X");
const view = (room, name) => peek(room, "minas", name);
const soft = (p) => p.then(() => true, () => false);
const attr = (page, sel, name) => page.$eval(sel, (e, n) => e.getAttribute(n), name).catch(() => null);
const phaseOf = (page) => attr(page, '[data-kit-game="minas"]', "data-phase");
const squaresOf = (page) => page.$$eval("[data-minas-grid] [data-at]", (els) => els.map((e) => e.getAttribute("data-sq")).join(""));
const racer = (page, id) => page.$eval(`[data-minas-racer="${id}"]`, (e) => ({ percent: Number(e.dataset.percent), booms: Number(e.dataset.booms), stuck: e.dataset.stuck === "true" }));
const isOff = (page) => attr(page, "[data-minas-grid]", "data-off").then((v) => v !== "false");
const ready = (page, ms = 20000) => waitFor(async () => !(await isOff(page)), ms, "o campo liberar");

/** Clicks a square where a person would: at its center, and only if nothing covers it. */
async function tap(page, at, button = "left") {
  const spot = await page.evaluate((i) => {
    const r = document.querySelector(`[data-at="${i}"]`)?.getBoundingClientRect();
    if (!r) return null;
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    return { x, y, hit: document.elementFromPoint(x, y)?.closest("[data-at]")?.getAttribute("data-at") === String(i) };
  }, at);
  if (!spot || !spot.hit) return false;
  await page.mouse.click(spot.x, spot.y, { button });
  return true;
}

function neighbors(at, cols, total) {
  const [r, c] = [Math.floor(at / cols), at % cols];
  const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const [y, x] = [r + dr, c + dc];
    if ((dr || dc) && y >= 0 && x >= 0 && x < cols && y * cols + x < total) out.push(y * cols + x);
  }
  return out;
}
/** What can be told from the numbers on screen: sure mines, safe squares, and the least risky guess. */
function think(squares, cols) {
  const mines = new Set();
  const safe = new Set();
  const risk = new Map();
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < squares.length; i++) {
      if (!/[1-8]/.test(squares[i])) continue;
      const near = neighbors(i, cols, squares.length);
      const known = near.filter((n) => squares[n] === "x" || mines.has(n)).length;
      const closed = near.filter((n) => "?f".includes(squares[n]) && !mines.has(n) && !safe.has(n));
      const left = Number(squares[i]) - known;
      if (closed.length === 0) continue;
      if (left === 0) closed.forEach((n) => safe.add(n));
      else if (left === closed.length) closed.forEach((n) => mines.add(n));
      else {
        closed.forEach((n) => risk.set(n, Math.max(risk.get(n) ?? 0, left / closed.length)));
        continue;
      }
      again = true;
    }
  }
  const guesses = [...risk].filter(([n]) => !mines.has(n) && !safe.has(n)).sort((a, b) => a[1] - b[1]);
  return { mines, safe: [...safe], guess: guesses[0]?.[0] };
}
/** Plays until the match ends (or `stop` says so). Returns how many clicks it took. */
async function solve(page, cols, { stop = async () => false, ms = 100000 } = {}) {
  const t0 = Date.now();
  let clicks = 0;
  while (Date.now() - t0 < ms && (await phaseOf(page)) === "playing" && !(await stop())) {
    if (await isOff(page)) {
      await sleep(60);
      continue;
    }
    const squares = await squaresOf(page);
    const { mines, safe, guess } = think(squares, cols);
    const rest = [...squares].flatMap((s, i) => (s === "?" && !mines.has(i) ? [i] : []));
    const todo = safe.length > 0 ? safe : [guess ?? rest[Math.floor(Math.random() * rest.length)]];
    for (const at of todo.slice(0, 12)) {
      if (at === undefined) break;
      await tap(page, at);
      clicks++;
    }
    await soft(waitFor(async () => (await squaresOf(page)) !== squares, 1500, "o campo mudar"));
  }
  return clicks;
}

async function open(user, path, sel = '[data-kit-game="minas"]') {
  await user.page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await waitSel(user.page, sel, 60000);
}

module.exports = async function minasSuite({ browser, stack }) {
  const people = [];
  const person = async (name, viewport = DESKTOP) => {
    const u = await newUser(browser, name, { viewport });
    people.push(u);
    return u;
  };
  try {
    // ── alone against bots, from the game page ───────────────────────────────
    suite("Campo Minado: contra bots");
    const zeca = await person("Zeca Minas");
    const z = zeca.page;
    await open(zeca, "/lobby/minas", '[data-kit-page="minas"]');
    await sleep(1200);
    await shot(z, "minas-pagina.png");
    await clickSel(z, '[data-choice="Campo"] [data-option="small"]');
    await z.evaluate(() => [...document.querySelectorAll("button")].filter((b) => ["1", "Fácil"].includes(b.textContent)).forEach((b) => b.click()));
    await clickSel(z, "[data-kit-playbots]");
    await waitSel(z, "[data-minas-countdown]", 60000);
    check("a contagem aparece e o campo espera por ela", await isOff(z));
    await shot(z, "minas-contagem.png");
    const solo = new URL(z.url()).pathname.split("/").pop();
    check("o endereço leva o campo e os bots", /bots=1&level=easy&field=small/.test(z.url()), z.url());
    await ready(z);
    const start = await squaresOf(z);
    check("81 casas, com o meio aberto e sem mina à vista", start.length === 81 && /^[0-8?]+$/.test(start) && start[40] === "0", start);
    const clicks = await solve(z, 9);
    check("a partida vai até o fim", (await phaseOf(z)) === "game_over", clicks);
    await sleep(900);
    await shot(z, "minas-fim-campo.png");
    const done = await view(solo, "Zeca Minas");
    check("no fim a tela mostra as minas, igual ao servidor", (await squaresOf(z)) === done.squares && [...done.squares].filter((c) => "mxf".includes(c)).length === MINES.small, done.squares);
    await z.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Jogar de novo/.test(b.textContent)), { timeout: 10000 });
    await sleep(700);
    await shot(z, "minas-fim-painel.png");
    const row = () => stack.mock.history.find((h) => h.room_id === `MINAS:${solo}`);
    check("o histórico guarda quem venceu e quanto cada um abriu", (await soft(waitFor(async () => !!row(), 6000, "o histórico"))) && row().winner_name === done.standings[0].name && row().players_summary[0].score === 100, row());
    await z.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Jogar de novo/.test(b.textContent)).click());
    check("'Jogar de novo' começa outra na hora", await soft(waitFor(async () => (await view(solo, "Zeca Minas")).gameNumber === 2 && (await phaseOf(z)) === "playing", 10000, "a outra partida")));

    // ── the biggest field, six at the table, at every screen size ────────────
    suite("Campo Minado: a Fazenda com 6 em todas as telas");
    await open(zeca, `/minas/${rid()}Z?bots=5&level=easy&field=large`);
    await ready(z);
    for (const [width, height] of SIZES) {
      await z.setViewport({ width, height });
      await sleep(500);
      const m = await z.evaluate(() => {
        const inside = (r) => r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5;
        const squares = [...document.querySelectorAll("[data-minas-grid] [data-at]")];
        const covered = squares.filter((e) => {
          const r = e.getBoundingClientRect();
          return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("[data-at]") !== e;
        });
        const parts = ["[data-minas-left]", "[data-minas-clock]", "[data-minas-racer]"].flatMap((s) => [...document.querySelectorAll(s)]);
        return {
          sideways: document.documentElement.scrollWidth - innerWidth,
          size: squares[0]?.getBoundingClientRect().width,
          outside: squares.filter((e) => !inside(e.getBoundingClientRect())).length,
          covered: covered.length,
          parts: parts.filter((e) => !inside(e.getBoundingClientRect())).length,
          racers: document.querySelectorAll("[data-minas-racer]").length,
          tool: !!document.querySelector('[data-minas-tool="flag"]')?.offsetParent,
        };
      });
      check(`${width}x${height}: as 224 casas à vista e clicáveis (${m.size}px), corrida e contadores na tela`, m.sideways <= 0 && m.size >= 20 && m.outside === 0 && m.covered === 0 && m.parts === 0 && m.racers === 6, m);
      check(`${width}x${height}: o botão da bandeira ${width / height < 1.3 ? "aparece" : "fica escondido (o mouse já faz)"}`, m.tool === width / height < 1.3, m.tool);
      await shot(z, `minas-fazenda-${width}x${height}.png`);
    }
    await clickSel(z, "[data-minas-zoom]");
    await sleep(300);
    const zoomed = await z.evaluate(() => ({ size: document.querySelector("[data-at]").getBoundingClientRect().width, sideways: document.documentElement.scrollWidth - innerWidth, scrolls: document.querySelector(".minas-box").scrollWidth > document.querySelector(".minas-box").clientWidth, left: document.querySelector(".minas-box").scrollLeft }));
    check("a lupa aumenta as casas, abre no meio do campo e só ele rola", zoomed.size >= 34 && zoomed.sideways <= 0 && zoomed.scrolls && zoomed.left > 50, zoomed);
    await shot(z, "minas-lupa-360x650.png");
    await z.setViewport(DESKTOP);

    // ── two people racing, and somebody watching ─────────────────────────────
    suite("Campo Minado: corrida entre duas pessoas");
    const room = rid();
    const [ana, bia, eva] = await Promise.all([person("Ana Minas"), person("Bia Minas"), person("Eva Minas")]);
    await open(ana, `/minas/${room}`, "[data-kit-lobby]");
    await waitSel(ana.page, '[data-seat="Ana Minas"]');
    await open(bia, `/minas/${room}`, "[data-kit-lobby]");
    await waitSel(ana.page, '[data-seat="Bia Minas"]');
    await clickSel(ana.page, '[data-choice="Campo"] [data-option="large"]');
    check("o campo escolhido pelo host chega pra todos, e só o host escolhe", (await soft(waitSel(bia.page, '[data-choice="Campo"] [data-option="large"][aria-pressed="true"]', 8000))) && (await bia.page.$$eval('[data-choice="Campo"] button', (b) => b.length === 1 && b[0].disabled)));
    await clickSel(ana.page, "[data-kit-start]");
    await Promise.all([ana, bia].map((u) => waitSel(u.page, "[data-minas-grid]")));
    await open(eva, `/minas/${room}`);
    check("quem chega depois só assiste, sem ver o campo de ninguém", (await soft(waitSel(eva.page, "[data-minas-watching]", 10000))) && !(await eva.page.$("[data-at]")) && (await view(room, "Eva Minas")).squares === "");
    await Promise.all([ready(ana.page), ready(bia.page)]);
    const born = await squaresOf(bia.page);
    check("as duas começam da mesma clareira", (await squaresOf(ana.page)) === born && born.length === 224, born);

    // flag: right button, then the F key takes it out
    const target = [...born].findIndex((s) => s === "?");
    await tap(ana.page, target, "right");
    check("botão direito põe a bandeira, e o contador desce", await soft(waitFor(async () => (await squaresOf(ana.page))[target] === "f" && (await attr(ana.page, "[data-minas-left]", "data-minas-left")) === String(MINES.large - 1), 5000, "a bandeira")));
    await tap(ana.page, target);
    await sleep(250);
    check("casa com bandeira não abre no clique", (await squaresOf(ana.page))[target] === "f");
    await ana.page.focus(`[data-at="${target}"]`);
    await ana.page.keyboard.press("f");
    check("a tecla F tira a bandeira", await soft(waitFor(async () => (await squaresOf(ana.page))[target] === "?", 5000, "a bandeira sair")));

    // a number with all its flags opens around
    let around = null;
    for (let i = 0; i < 25 && !around; i++) {
      const squares = await squaresOf(ana.page);
      const { mines, safe, guess } = think(squares, COLS.large);
      for (let n = 0; n < squares.length && !around; n++) {
        if (!/[1-8]/.test(squares[n])) continue;
        const near = neighbors(n, COLS.large, 224);
        const flags = near.filter((x) => mines.has(x));
        const closed = near.filter((x) => squares[x] === "?" && !mines.has(x));
        if (!near.some((x) => squares[x] === "x") && flags.length === Number(squares[n]) && closed.length > 0) around = { n, flags, closed };
      }
      if (!around) {
        await ready(ana.page);
        await tap(ana.page, safe[0] ?? guess);
        await sleep(200);
      }
    }
    if (check("achou um número pra testar o atalho", !!around)) {
      await ready(ana.page);
      for (const f of around.flags) await tap(ana.page, f, "right");
      await waitFor(async () => around.flags.every((f) => f !== undefined) && [...(await squaresOf(ana.page))].filter((s) => s === "f").length === around.flags.length, 5000, "as bandeiras");
      await tap(ana.page, around.n);
      check("clicar no número com as bandeiras certas abre o resto em volta", await soft(waitFor(async () => { const s = await squaresOf(ana.page); return around.closed.every((c) => /[0-8]/.test(s[c])); }, 5000, "abrir em volta")));
    }
    check("o campo da Bia continua como nasceu", (await squaresOf(bia.page)) === born && (await view(room, "Bia Minas")).squares === born);
    const anas = (await view(room, "Ana Minas")).players[0].percent;
    check("a barra da Ana anda na tela da Bia e na de quem assiste", anas > 0 && (await soft(waitFor(async () => (await racer(bia.page, "Ana Minas")).percent === anas && (await racer(eva.page, "Ana Minas")).percent === anas, 5000, "a porcentagem"))), anas);
    await shot(eva.page, "minas-assistindo.png");

    // Bia steps on a mine: she digs at random until it blows
    const onScreen = bia.page.evaluate(() => new Promise((resolve) => {
      const seen = new MutationObserver(() => {
        const cover = document.querySelector("[data-minas-stuck]");
        if (cover) resolve({ text: cover.textContent, off: document.querySelector("[data-minas-grid]").dataset.off });
      });
      seen.observe(document.body, { subtree: true, childList: true });
      setTimeout(() => resolve(null), 40000);
    }));
    for (let i = 0; i < 80 && (await racer(bia.page, "Bia Minas")).booms === 0; i++) {
      const s = await squaresOf(bia.page);
      const closed = [...s].flatMap((c, at) => (c === "?" ? [at] : []));
      await tap(bia.page, closed[Math.floor(Math.random() * closed.length)]);
      await sleep(90);
    }
    await shot(bia.page, "minas-preso.png");
    const cover = await onScreen;
    check("pisar na mina prende: aviso na tela e campo travado", !!cover && /Preso!/.test(cover.text) && cover.off === "true", cover);
    check("a Ana vê que a Bia pisou numa mina, sem saber onde", (await racer(ana.page, "Bia Minas")).booms === 1 && !(await squaresOf(ana.page)).includes("x"));
    check("depois da espera ela volta a cavar", await soft(ready(bia.page, 10000)));

    const before = await squaresOf(bia.page);
    await bia.page.reload({ waitUntil: "domcontentloaded" });
    await waitSel(bia.page, "[data-at]", 30000);
    check("recarregar a página devolve o campo do jeito que estava", (await squaresOf(bia.page)) === before, before);

    await solve(ana.page, COLS.large, { ms: 120000 });
    check("a Ana limpa a Fazenda e vence", (await phaseOf(ana.page)) === "game_over" && (await view(room, "Ana Minas")).winnerId === "Ana Minas");
    const [bEnd, eEnd] = [await view(room, "Bia Minas"), await view(room, "Eva Minas")];
    check("a Bia vê onde estavam as minas; quem assiste vê o campo da vencedora", [...bEnd.squares].filter((c) => "mxf".includes(c)).length === MINES.large && (await soft(waitFor(async () => (await squaresOf(eva.page)) === eEnd.squares, 5000, "o campo na tela da Eva"))) && !eEnd.squares.includes("?"));
    await bia.page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Voltar para a sala/.test(b.textContent)), { timeout: 10000 });
    await sleep(500);
    await shot(bia.page, "minas-derrota.png");
    await bia.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Voltar para a sala/.test(b.textContent)).click());
    check("a revanche leva todo mundo de volta pra sala, com o mesmo campo", (await soft(waitSel(ana.page, '[data-choice="Campo"] [data-option="large"][aria-pressed="true"]', 10000))) && (await soft(waitSel(bia.page, "[data-kit-lobby]", 5000))));
    check("quem assistia ganha um lugar na sala", await soft(waitSel(ana.page, '[data-seat="Eva Minas"]', 10000)));

    // ── fingers ──────────────────────────────────────────────────────────────
    suite("Campo Minado: no celular, com o dedo");
    const cel = await person("Celi Minas", { width: 360, height: 650, isMobile: true, hasTouch: true });
    const c = cel.page;
    await open(cel, `/minas/${rid()}C?bots=1&level=easy&field=medium`);
    await ready(c);
    const cdp = await c.target().createCDPSession();
    const center = (at) => c.$eval(`[data-at="${at}"]`, (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const finger = async (at, ms) => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [await center(at)] });
      await sleep(ms);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const closed = [...(await squaresOf(c))].flatMap((s, i) => (s === "?" ? [i] : []));
    await finger(closed[0], 600);
    await sleep(400);
    check("segurar o dedo põe a bandeira (e não abre a casa)", (await squaresOf(c))[closed[0]] === "f", (await squaresOf(c))[closed[0]]);
    await c.tap('[data-minas-tool="flag"]');
    await finger(closed[1], 40);
    check("com a Bandeira escolhida, o toque marca", await soft(waitFor(async () => (await squaresOf(c))[closed[1]] === "f", 4000, "a bandeira do toque")));
    await c.tap('[data-minas-tool="dig"]');
    await finger(closed[2], 40);
    check("com Cavar escolhido, o toque abre", await soft(waitFor(async () => /[0-8x]/.test((await squaresOf(c))[closed[2]]), 4000, "a casa abrir")));
    await shot(c, "minas-celular.png");
    // the same screen, stuck, and the menu card
    for (let i = 0; i < 60 && (await racer(c, "Celi Minas")).booms === 0 && (await phaseOf(c)) === "playing"; i++) {
      const left = [...(await squaresOf(c))].flatMap((s, n) => (s === "?" ? [n] : []));
      if (left.length === 0) break;
      await finger(left[Math.floor(Math.random() * left.length)], 30);
      await sleep(120);
    }
    await shot(c, "minas-celular-preso.png");
    const card = await person("Duda Minas", { width: 1366, height: 633 });
    await open(card, "/lobby", 'a[href="/lobby/minas"]');
    await card.page.$eval('a[href="/lobby/minas"]', (e) => e.scrollIntoView({ block: "center" }));
    await sleep(1800);
    await shot(card.page, "minas-menu.png");

    const errors = people.flatMap((u) => u.errors.map((e) => `${u.name}: ${e}`)).filter((e) => !/WebSocket|favicon|Failed to load resource/.test(e));
    check("nenhum erro no navegador", errors.length === 0, errors.slice(0, 4));
  } catch (e) {
    // What everybody was looking at when it stopped.
    for (const u of people) {
      const where = await u.page.evaluate(() => ({ url: location.href, text: document.body.innerText.replace(/\s+/g, " ").slice(0, 400) })).catch(() => null);
      console.log("   ", u.name, JSON.stringify(where), u.errors.slice(-3).join(" | "));
      await shot(u.page, `minas-erro-${u.name.split(" ")[0]}.png`).catch(() => {});
    }
    throw e;
  } finally {
    await Promise.all(people.map((u) => u.close()));
  }
};

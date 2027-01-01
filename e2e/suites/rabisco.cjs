// "rabisco" suite: a whole drawing match THROUGH THE SCREEN. Ana, Bia and a watcher (Eva) are in their own Chrome; Caio and
// Duda are raw connections. It covers:
//   • creating the room, entering by code, settings that only the host changes;
//   • picking a word, drawing with the mouse (pen, sizes, bucket, eraser, undo, clear) and everybody else seeing THE SAME
//     picture while the pen is still down (the pixels of the canvases are compared);
//   • the word never reaching who guesses or watches; wrong, close ("quase!", only to who tried) and right guesses, the hint;
//   • reloading in the middle: who guesses and who draws get the drawing back, and the drawer goes on;
//   • giving up, a drawer who drops, the end panel, the match_history row and another match;
//   • a full table (10 people) seen from a phone: finger instead of mouse, keyboard open, phone lying down;
//   • the layout at real usable screen sizes, for who draws and for who guesses (PNGs in e2e/out/).
// The room clock runs RABISCO_SPEED times faster: 120 s of drawing are 30 s here with 4.
//   node e2e/run.cjs rabisco

const { BASE, suite, check, newUser, waitSel, sleep, shot, peek, rawPlayer, waitFor } = require("../kit.cjs");

const VIEWPORTS = [
  { name: "1536x730", w: 1536, h: 730 },
  { name: "1366x633", w: 1366, h: 633 },
  { name: "960x945", w: 960, h: 945 },
  { name: "412x780", w: 412, h: 780 },
  { name: "360x650", w: 360, h: 650 },
];
const DESKTOP = { width: 1536, height: 730 };

const attr = (page, sel, name) => page.$eval(sel, (e, n) => e.getAttribute(n), name).catch(() => null);
const phaseOf = (page) => attr(page, "[data-kit-game]", "data-phase");
const txt = (page, sel) => page.$eval(sel, (e) => e.textContent).catch(() => "");
const until = (fn, ms, what) => waitFor(fn, ms, what).catch(() => false);
const plain = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** What is painted on the canvas of this page: how many samples are not white, and a small copy to compare. */
const picture = (page) =>
  page.$eval("[data-rab-canvas]", (c) => {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let inked = 0;
    const small = [];
    for (let y = 5; y < c.height; y += 9)
      for (let x = 5; x < c.width; x += 9) {
        const i = (y * c.width + x) * 4;
        if (d[i] + d[i + 1] + d[i + 2] < 740) inked++;
        small.push(d[i], d[i + 1], d[i + 2]);
      }
    return { inked, small };
  });
/** Share of the samples that differ between two pictures. */
const difference = (a, b) => a.small.filter((v, i) => Math.abs(v - b.small[i]) > 24).length / a.small.length;
async function samePicture(a, b, what, ms = 6000) {
  let last = 1;
  const ok = await until(async () => (last = difference(await picture(a), await picture(b))) < 0.002, ms, what);
  check(what, ok, last);
}
/** Color of the paper at a point (paper units). */
const colorAt = (page, x, y) => page.$eval("[data-rab-canvas]", (c, x, y) => [...c.getContext("2d").getImageData(Math.round(x * 1.5), Math.round(y * 1.5), 1, 1).data].slice(0, 3).join(","), x, y);

async function at(page, x, y) {
  const r = await page.$eval("[data-rab-canvas]", (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; });
  return [r.l + (x / 1000) * r.w, r.t + (y / 750) * r.h];
}
/** One stroke with the mouse through these points (paper units); `held` runs with the button still down. */
async function stroke(page, points, held) {
  const [first, ...rest] = points;
  await page.mouse.move(...(await at(page, ...first)));
  await page.mouse.down();
  for (const p of rest) await page.mouse.move(...(await at(page, ...p)), { steps: 6 });
  if (held) await held();
  await page.mouse.up();
}
/** A raw player who comes back when the connection drops (editing the server's code in development restarts every room). */
function steady(room, name) {
  const p = { raw: null, done: false, seen: [] };
  const open = () => {
    p.raw = rawPlayer(room, "rabisco", name);
    p.raw.opened.catch(() => {});
    p.raw.ws.on("message", (d) => p.seen.push(d.toString()));
    p.raw.ws.on("close", () => !p.done && setTimeout(open, 300));
  };
  open();
  p.send = (m) => p.raw.send(m);
  p.waitFor = (fn, ms, what) => waitFor(() => p.raw.view && fn(p.raw.view), ms, what);
  p.close = () => {
    p.done = true;
    p.raw.close();
  };
  return p;
}
const click = async (page, x, y) => page.mouse.click(...(await at(page, x, y)));
const tap = (page, sel) => page.click(sel);

async function guess(page, text) {
  await page.click("[data-rab-input]");
  await page.type("[data-rab-input]", text);
  await page.keyboard.press("Enter");
}

/** At one size: nothing overflows sideways, and each control is on screen, in front and big enough. */
async function layoutAt(page, vp, sels, label) {
  await page.setViewport({ ...(page.viewport() || {}), width: vp.w, height: vp.h });
  await sleep(450);
  const m = await page.evaluate((sels) => {
    // The Next.js dev tools badge (bottom left) only exists in `next dev`: it is not part of the game screen.
    document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none"));
    const out = { overflowX: document.documentElement.scrollWidth - window.innerWidth, items: {}, paper: null };
    const paper = document.querySelector("[data-rab-paper]")?.getBoundingClientRect();
    if (paper) out.paper = { w: Math.round(paper.width), h: Math.round(paper.height), ratio: paper.width / paper.height };
    for (const s of sels) {
      const els = [...document.querySelectorAll(s)];
      const bad = els.filter((el) => {
        const r = el.getBoundingClientRect();
        const inside = r.width >= 18 && r.height >= 18 && r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !(inside && hit && (hit === el || el.contains(hit)));
      });
      out.items[s] = els.length === 0 ? "não existe" : bad.length === 0 ? "ok" : `${bad.length} de ${els.length} fora, cobertos ou pequenos: ${JSON.stringify(bad[0].getBoundingClientRect())}`;
    }
    return out;
  }, sels);
  check(`${label} @${vp.name}: nada vaza pro lado`, m.overflowX <= 1, m.overflowX);
  if (m.paper) check(`${label} @${vp.name}: o papel é 4:3 e grande (${m.paper.w}x${m.paper.h})`, Math.abs(m.paper.ratio - 4 / 3) < 0.02 && m.paper.w >= (vp.paper ?? Math.min(vp.w * 0.85, 460)), m.paper);
  for (const [s, v] of Object.entries(m.items)) check(`${label} @${vp.name}: ${s} na tela e clicável`, v === "ok", v);
  await shot(page, `rabisco-${label}-${vp.name}.png`);
}

module.exports = async function rabisco({ browser, stack }) {
  const ana = await newUser(browser, "Ana", { viewport: DESKTOP });
  const bia = await newUser(browser, "Bia", { viewport: DESKTOP });
  const eva = await newUser(browser, "Eva", { viewport: DESKTOP });
  const raws = [];
  try {
    // ── the page of the game and the lobby ──────────────────────────────────
    suite("Rabisco: sala");
    await ana.page.goto(`${BASE}/lobby/rabisco`, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, "[data-kit-create]", 90000);
    await shot(ana.page, "rabisco-page-1536x730.png");
    await tap(ana.page, "[data-kit-create]");
    await waitSel(ana.page, "[data-kit-lobby]", 90000);
    const room = ana.page.url().split("/").pop();
    const view = (name) => peek(room, "rabisco", name);
    await bia.page.goto(`${BASE}/lobby/rabisco`, { waitUntil: "domcontentloaded" });
    await waitSel(bia.page, "#room-code", 60000);
    await bia.page.type("#room-code", room);
    await bia.page.keyboard.press("Enter");
    await waitSel(bia.page, "[data-kit-lobby]", 60000);
    const caio = steady(room, "Caio");
    raws.push(caio);
    await caio.waitFor((v) => v.players.some((p) => p.id === "Caio"), 8000, "Caio na sala");
    const duda = steady(room, "Duda");
    raws.push(duda);
    await waitFor(async () => (await view("Zed")).players.length === 4, 10000, "4 pessoas");
    await tap(ana.page, '[data-choice="Voltas"] [data-option="1"]');
    await tap(ana.page, '[data-choice="Tempo de cada desenho"] [data-option="120"]');
    check("os ajustes do host valem", await until(async () => { const v = await view("Zed"); return v.rounds === 1 && v.seconds === 120; }, 8000, "ajustes"));
    check("quem não é host só vê o escolhido", await until(async () => (await bia.page.$$eval('[data-choice="Tempo de cada desenho"] [data-option]', (e) => e.map((x) => x.textContent + x.disabled).join())) === "120 strue", 5000, "120 s"));
    for (const vp of [VIEWPORTS[0], VIEWPORTS[4]]) await layoutAt(ana.page, vp, [], "lobby");
    await ana.page.setViewport(DESKTOP);

    // ── drawing 1: Ana ──────────────────────────────────────────────────────
    suite("Rabisco: Ana desenha");
    await tap(ana.page, "[data-kit-start]");
    await waitSel(ana.page, "[data-rab-pick]", 8000);
    await eva.page.goto(`${BASE}/rabisco/${room}`, { waitUntil: "domcontentloaded" });
    check("quem desenha escolhe entre 3 palavras", (await ana.page.$$("[data-rab-pick]")).length === 3);
    check("os outros esperam", await until(() => bia.page.$("[data-rab-waiting]"), 3000, "espera") && !(await bia.page.$("[data-rab-pick]")));
    await Promise.all([shot(ana.page, "rabisco-pick-1536x730.png"), shot(bia.page, "rabisco-waiting-1536x730.png")]);
    await ana.page.$$eval("[data-rab-pick]", (e) => e[1].click());
    await waitFor(async () => (await phaseOf(bia.page)) === "drawing", 8000, "o desenho começar");
    const word = (await view("Ana")).word.text;
    check("a palavra está na tela de quem desenha", (await attr(ana.page, "[data-rab-word]", "data-rab-word")).toLowerCase() === word.toLowerCase(), word);
    const boxes = await attr(bia.page, "[data-rab-word]", "data-rab-word");
    check("quem chuta vê só os quadradinhos", boxes.length === word.length && !/[\p{L}\p{N}]/u.test(boxes), boxes);
    check("o campo de chute já tem o foco", await until(() => bia.page.evaluate(() => document.activeElement?.hasAttribute("data-rab-input")), 3000, "foco"));

    let live = null;
    await stroke(ana.page, [[200, 600], [200, 350], [400, 180], [600, 350], [600, 600], [200, 600]], async () => {
      live = await until(async () => (await picture(bia.page)).inked > 60, 4000, "o traço ao vivo");
    });
    check("os outros veem o traço com a caneta ainda no papel", live);
    await tap(ana.page, '[data-rab-tool="bucket"]');
    await tap(ana.page, '[data-rab-color="4"]');
    await click(ana.page, 400, 450);
    check("o balde pinta por dentro e não vaza", (await colorAt(ana.page, 400, 450)) === "220,38,38" && (await colorAt(ana.page, 800, 100)) === "255,255,255", await colorAt(ana.page, 800, 100));
    await tap(ana.page, '[data-rab-size="2"]');
    await tap(ana.page, '[data-rab-color="13"]');
    await stroke(ana.page, [[750, 150], [820, 220], [900, 150], [960, 300]]);
    await tap(ana.page, '[data-rab-tool="eraser"]');
    await stroke(ana.page, [[400, 520], [450, 520]]);
    check("a borracha apaga", (await colorAt(ana.page, 425, 520)) === "255,255,255", await colorAt(ana.page, 425, 520));
    await samePicture(ana.page, bia.page, "a Bia vê o mesmo desenho, ponto por ponto");
    await samePicture(ana.page, eva.page, "quem assiste também (chegou depois do começo)");
    const full = (await picture(ana.page)).inked;
    await tap(ana.page, '[data-rab-tool="clear"]');
    check("limpar apaga pra todos", await until(async () => (await picture(bia.page)).inked === 0, 3000, "papel limpo"));
    await tap(ana.page, '[data-rab-tool="undo"]');
    check("desfazer traz de volta", await until(async () => (await picture(bia.page)).inked === full, 3000, "de volta"));
    await Promise.all([shot(ana.page, "rabisco-draw-1536x730.png"), shot(eva.page, "rabisco-watch-1536x730.png")]);
    check("quem assiste não tem ferramentas nem campo", !(await eva.page.$("[data-rab-tools]")) && !(await eva.page.$("[data-rab-input]")) && !!(await eva.page.$("[data-kit-watching]")));

    await guess(bia.page, "nada a ver");
    check("o chute errado aparece pra todos", await until(async () => (await txt(ana.page, "[data-rab-guesses]")).includes("nada a ver"), 4000, "chute"));
    check("depois de chutar o campo está vazio e com foco", await bia.page.evaluate(() => { const i = document.querySelector("[data-rab-input]"); return i.value === "" && document.activeElement === i; }));
    // From far to near: stops at the first one that is "quase".
    let near = null;
    for (let k = Math.min(4, word.length - 1); k > 0 && !near; k--) {
      const text = word.slice(0, -k) + "x".repeat(k);
      await sleep(550);
      await guess(bia.page, text);
      const g = await waitFor(async () => (await view("Bia")).guesses.some((x) => x.text === text || x.result === "right"), 3000, "o chute").then(async () => (await view("Bia")).guesses.at(-1));
      if (g.result === "close") near = text;
      if (g.result === "right") break;
    }
    if (near) {
      check("“quase!” só pra quem chutou", (await until(() => bia.page.$('[data-rab-guess="close"]'), 3000, "quase")) && !(await ana.page.$('[data-rab-guess="close"]')) && !(await eva.page.$('[data-rab-guess="close"]')), near);
      check("o status da Bia avisa", (await txt(bia.page, "[data-kit-status]")).startsWith("Quase!"), await txt(bia.page, "[data-kit-status]"));
    }
    if (word.replace(/[^\p{L}]/gu, "").length > 3) {
      const hinted = await until(async () => /[\p{L}\p{N}]/u.test(await attr(bia.page, "[data-rab-word]", "data-rab-word")), 25000, "a dica");
      const shown = (await attr(bia.page, "[data-rab-word]", "data-rab-word")).toLowerCase();
      check("a dica abre uma letra certa no lugar certo", hinted && [...shown].every((ch, i) => ch === "_" || ch === word[i].toLowerCase()), shown);
    }
    check("até aqui a palavra não chegou em nenhuma mensagem dos outros", duda.seen.length > 10 && !duda.seen.some((m) => m.includes(JSON.stringify(word))) && !plain(await bia.page.evaluate(() => document.body.innerHTML)).includes(`>${plain(word)}<`), duda.seen.length);
    if ((await view("Zed")).solves.length === 0) await guess(bia.page, word.toUpperCase());
    check("quem acerta ganha 10 + 2", await until(async () => (await attr(ana.page, '[data-rab-player="Bia"]', "data-score")) === "12", 4000, "pontos"), await attr(ana.page, '[data-rab-player="Bia"]', "data-score"));
    check("pros outros, só o aviso de que acertou", (await txt(eva.page, '[data-rab-guess="right"]')).includes("acertou!") && !(await txt(eva.page, "[data-rab-guesses]")).includes(word));
    check("a Bia vê a palavra inteira", await until(async () => (await attr(bia.page, "[data-rab-word]", "data-rab-word")) === word, 3000, "palavra"));
    caio.send({ type: "guess", text: word });
    duda.send({ type: "guess", text: word });
    check("com todos certos o desenho termina e a palavra aparece", await until(async () => (await txt(eva.page, "[data-rab-reveal]")) === word, 5000, "o fim"), word);
    check("quem desenhou ganha 10 + 2", (await attr(eva.page, '[data-rab-player="Ana"]', "data-score")) === "12", await attr(eva.page, '[data-rab-player="Ana"]', "data-score"));
    await shot(eva.page, "rabisco-note-1536x730.png");

    // ── drawing 2: Bia, sizes of screen ─────────────────────────────────────
    suite("Rabisco: Bia desenha, tamanhos de tela");
    await waitSel(bia.page, "[data-rab-pick]", 8000);
    await bia.page.$$eval("[data-rab-pick]", (e) => e[2].click());
    await waitSel(ana.page, "[data-rab-input]", 8000);
    await waitFor(async () => (await phaseOf(ana.page)) === "drawing", 8000, "o desenho 2");
    check("o papel começa em branco", (await picture(bia.page)).inked === 0 && (await picture(ana.page)).inked === 0);
    const word2 = (await view("Bia")).word.text;
    for (const [i, text] of ["casa", "um prédio bem alto", "torre"].entries()) (i % 2 ? caio : duda).send({ type: "guess", text });
    const drawer = async () => {
      for (const [i, vp] of VIEWPORTS.entries()) {
        await layoutAt(bia.page, vp, ["[data-rab-color]", "[data-rab-size]", "[data-rab-tool]", "[data-rab-giveup]", "[data-rab-canvas]"], "draw");
        await tap(bia.page, `[data-rab-color="${4 + i * 2}"]`);
        await stroke(bia.page, [[100, 100 + i * 120], [500, 160 + i * 120], [900, 100 + i * 120]]);
        check(`draw @${vp.name}: o traço cai onde o mouse está`, (await colorAt(bia.page, 500, 160 + i * 120)) !== "255,255,255");
      }
    };
    const guesser = async () => {
      for (const vp of VIEWPORTS) await layoutAt(ana.page, vp, ["[data-rab-input]", "[data-rab-guesses]", "[data-rab-canvas]"], "guess");
    };
    await Promise.all([drawer(), guesser()]);
    await samePicture(bia.page, ana.page, "com telas de tamanhos diferentes, o desenho é o mesmo");

    const before = await picture(bia.page);
    await Promise.all([bia.page.reload({ waitUntil: "domcontentloaded" }), ana.page.reload({ waitUntil: "domcontentloaded" })]);
    await Promise.all([waitSel(bia.page, "[data-rab-tools]", 20000), waitSel(ana.page, "[data-rab-input]", 20000)]);
    const back = await until(async () => difference(before, await picture(bia.page)) < 0.002 && difference(before, await picture(ana.page)) < 0.002, 6000, "o desenho voltar");
    check("recarregar no meio devolve o desenho pra quem desenha e pra quem chuta", back);
    await stroke(bia.page, [[500, 50], [500, 700]]);
    check("quem recarregou continua desenhando", await until(async () => (await colorAt(ana.page, 500, 650)) !== "255,255,255", 4000, "o traço novo"));
    await guess(ana.page, word2);
    caio.send({ type: "guess", text: word2 });
    duda.send({ type: "guess", text: word2 });
    await waitSel(ana.page, "[data-rab-note]", 8000);
    await shot(ana.page, "rabisco-note-360x650.png");

    // ── drawings 3 and 4: giving up, dropping ───────────────────────────────
    suite("Rabisco: desistir, cair e o fim");
    await caio.waitFor((v) => v.card, 8000, "a vez do Caio");
    caio.send({ type: "pick", wordId: caio.raw.view.card[0].id });
    await caio.waitFor((v) => v.phase === "drawing", 4000, "o desenho 3");
    caio.send({ type: "ink", turn: 3, op: { k: "down", c: 15, s: 3, p: [100, 100, 500, 400, 900, 100] } });
    check("o desenho de outra pessoa chega", await until(async () => (await picture(bia.page)).inked > 100, 4000, "o traço do Caio"));
    check("quem desenhou antes volta a chutar", !!(await bia.page.$("[data-rab-input]")) && !(await bia.page.$("[data-rab-tools]")));
    await bia.page.$eval("[data-rab-canvas]", (c) => c.scrollIntoView());
    const inkBefore = (await picture(ana.page)).inked;
    await stroke(ana.page, [[100, 600], [900, 600]]);
    check("quem chuta não risca o papel", (await picture(ana.page)).inked === inkBefore);
    caio.send({ type: "give_up" });
    check("desistir mostra a palavra", await until(async () => (await txt(ana.page, "[data-rab-note]")).includes("Caio desistiu"), 4000, "desistiu"));
    await duda.waitFor((v) => v.card, 8000, "a vez da Duda");
    duda.close();
    await waitFor(async () => (await view("Zed")).phase === "game_over", 15000, "o fim da partida");
    const last = await view("Zed");
    check("quem caiu na sua vez foi pulado", last.reason === "away" || last.players.find((p) => p.id === "Duda").connected === false, last.reason);
    check("o fim aparece pra todos", (await Promise.all([ana, bia, eva].map((u) => until(() => u.page.evaluate((n) => document.body.innerText.includes(n) && /pts/.test(document.body.innerText) && !!document.querySelector('[data-phase="game_over"]'), last.standings[0].name), 6000, "o painel")))).every(Boolean));
    await sleep(700);
    await Promise.all([shot(ana.page, "rabisco-end-360x650.png"), shot(eva.page, "rabisco-end-1536x730.png")]);
    const row = await until(() => stack.mock.history.some((h) => h.room_id === `RABISCO:${room}`), 6000, "o histórico");
    const saved = stack.mock.history.find((h) => h.room_id === `RABISCO:${room}`);
    check("a partida entrou no histórico com o placar", row && saved.winner_name === last.standings[0].name && saved.players_summary.length === 4 && saved.players_summary[0].score === last.standings[0].score, saved);

    // ── another match, on phones ────────────────────────────────────────────
    suite("Rabisco: outra partida, no celular");
    await bia.page.setViewport({ width: 412, height: 780 });
    await ana.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Voltar para a sala/.test(b.textContent)).click());
    await Promise.all([ana, bia].map((u) => waitSel(u.page, "[data-kit-lobby]", 8000)));
    check("todos voltam pra sala", (await view("Zed")).phase === "lobby");
    await until(async () => (await view("Zed")).players.length >= 3, 3000, "todos na sala");
    await ana.page.$eval("[data-kit-start]", (e) => e.click());
    const first = { Ana: ana, Bia: bia }[(await waitFor(async () => (await view("Zed")).phase === "picking", 8000, "outra partida"), await view("Zed")).drawerId];
    check("o placar recomeça do zero", (await view("Zed")).players.every((p) => p.score === 0));
    if (first === ana) {
      await waitSel(ana.page, "[data-rab-pick]", 4000);
      await layoutAt(ana.page, VIEWPORTS[4], ["[data-rab-pick]"], "pick");
      await tap(ana.page, "[data-rab-pick]");
      await waitSel(ana.page, "[data-rab-giveup]", 5000);
      await tap(ana.page, "[data-rab-giveup]");
      check("desistir pede confirmação", (await txt(ana.page, "[data-rab-giveup]")).includes("Tem certeza?") && (await phaseOf(ana.page)) === "drawing");
      await tap(ana.page, "[data-rab-giveup]");
      check("e o segundo toque desiste", await until(async () => (await txt(bia.page, "[data-rab-note]")).includes("Ana desistiu"), 4000, "desistiu"));
    }

    // ── ten people, one of them on a phone ──────────────────────────────────
    suite("Rabisco: mesa cheia, no celular");
    const big = `R${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const names = ["Zeca", "Caio", "Duda", "Fabiana", "Gil", "Helena Maria", "Igor", "Joana", "Kim"];
    const host = steady(big, names[0]);
    raws.push(host);
    await host.waitFor((v) => v.hostId === "Zeca", 8000, "o Zeca na sala");
    await ana.page.setViewport({ width: 412, height: 780, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await ana.page.goto(`${BASE}/rabisco/${big}`, { waitUntil: "domcontentloaded" });
    await host.waitFor((v) => v.players.length === 2, 20000, "a Ana na sala");
    const crowd = names.slice(1).map((n) => steady(big, n));
    raws.push(...crowd);
    await host.waitFor((v) => v.players.length === 10, 10000, "10 pessoas");
    host.send({ type: "set_seconds", seconds: 120 });
    host.send({ type: "start" });
    await host.waitFor((v) => v.card, 5000, "a vez do Zeca");
    host.send({ type: "pick", wordId: host.raw.view.card[2].id });
    await host.waitFor((v) => v.phase === "drawing", 4000, "o desenho do Zeca");
    host.send({ type: "ink", turn: 1, op: { k: "down", c: 14, s: 2, p: [150, 600, 500, 100, 850, 600, 150, 600] } });
    host.send({ type: "ink", turn: 1, op: { k: "fill", c: 8, x: 500, y: 400 } });
    crowd.forEach((p, i) => p.send({ type: "guess", text: ["triângulo", "pirâmide do Egito", "montanha", "telhado", "queijo", "barraca", "vulcão", "chapéu"][i] }));
    const PHONE = [VIEWPORTS[3], VIEWPORTS[4], { name: "412x480-teclado", w: 412, h: 480, paper: 280 }, { name: "780x360-deitado", w: 780, h: 360, paper: 240 }];
    await waitSel(ana.page, "[data-rab-input]", 8000);
    for (const vp of [VIEWPORTS[1], VIEWPORTS[2], ...PHONE]) await layoutAt(ana.page, vp, ["[data-rab-input]", "[data-rab-canvas]", ...(vp.h > 500 ? ["[data-rab-player]", "[data-rab-guesses]"] : [])], "cheia-guess");
    await ana.page.setViewport({ ...ana.page.viewport(), width: 412, height: 780 });
    host.send({ type: "give_up" });
    await waitSel(ana.page, "[data-rab-pick]", 8000);
    await ana.page.tap("[data-rab-pick]");
    await waitSel(ana.page, "[data-rab-giveup]", 5000);
    await sleep(300);
    // A finger going down the paper draws, and doesn't scroll the page.
    const cdp = await ana.page.target().createCDPSession();
    const touch = async (type, ...xy) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: xy.length ? [{ x: xy[0], y: xy[1] }] : [] });
    await touch("touchStart", ...(await at(ana.page, 500, 80)));
    for (let y = 120; y <= 700; y += 40) await touch("touchMove", ...(await at(ana.page, 500, y)));
    await touch("touchEnd");
    const far = async () => (await colorAt(ana.page, 500, 640)) !== "255,255,255";
    check("o dedo desenha", await until(far, 3000, "o traço do dedo"));
    check("e a página não rola", await ana.page.evaluate(() => window.scrollY === 0 && window.visualViewport.offsetTop === 0));
    crowd.forEach((p, i) => p.send({ type: "guess", text: `chute ${i}` }));
    // Two rows of people and the tools on the smallest phone: the paper gives up some width.
    for (const vp of [VIEWPORTS[1], VIEWPORTS[2], PHONE[0], { ...PHONE[1], paper: 250 }, PHONE[3]]) await layoutAt(ana.page, vp, ["[data-rab-color]", "[data-rab-size]", "[data-rab-tool]", "[data-rab-giveup]", "[data-rab-canvas]", ...(vp.h > 500 ? ["[data-rab-player]"] : [])], "cheia-draw");

    for (const u of [ana, bia]) {
      const bad = u.errors.filter((e) => !/favicon|WebSocket|Download the React DevTools|net::ERR|Failed to load resource/i.test(e));
      check(`sem erros no console da ${u.name}`, bad.length === 0, bad.slice(0, 3));
    }
  } finally {
    for (const r of raws) r.close();
    await Promise.all([ana, bia, eva].map((u) => u.close()));
  }
};

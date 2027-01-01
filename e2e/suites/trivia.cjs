/* eslint-disable @typescript-eslint/no-require-imports -- the E2E scripts are plain CommonJS */
// "trivia" suite: the quiz played THROUGH THE SCREEN against the real room server, checked against the server state.
//   • solo: from the game page (themes, questions, seconds, bots) to the end against 3 bots, with the mouse and the keyboard;
//     the points on screen are the server's; the end panel, the history row, and another match with other questions.
//   • layout: 10 people measured at real usable screen sizes, with the longest question and the longest options of the bank.
//   • trio: three people (one of them a raw connection) and somebody watching: settings only for the host, answers in secret,
//     closing as soon as everybody answered, the time running out, a reload that keeps my answer, "Continuar" for everybody,
//     the rematch; and the question bank never reaches the browser.
// It passes at normal speed and with TRIVIA_SPEED:4. PNGs in e2e/out/trivia-*.

const fs = require("node:fs");
const path = require("node:path");
const { ROOT, BASE, suite, check, newUser, waitSel, sleep, shot, peek, rawPlayer, waitFor, exists } = require("../kit.cjs");

const VIEWPORTS = [
  { name: "360x650", width: 360, height: 650 },
  { name: "412x780", width: 412, height: 780 },
  { name: "960x945", width: 960, height: 945 },
  { name: "1366x633", width: 1366, height: 633 },
  { name: "1536x730", width: 1536, height: 730 },
];
const [SMALL, PHONE, , , DESKTOP] = VIEWPORTS;

// The bank, read from the source: it is how the suite knows the right answers (the screen doesn't, before the reveal).
const BANK = new Map();
const DIR = path.join(ROOT, "src", "lib", "trivia", "questions");
for (const f of fs.readdirSync(DIR)) {
  for (const line of fs.readFileSync(path.join(DIR, f), "utf8").split(/\r?\n/)) {
    if (!/^ {2}\[[123], ".*\],$/.test(line)) continue;
    const [, text, right, ...wrong] = JSON.parse(line.trim().slice(0, -1));
    BANK.set(text, { text, right, options: [right, ...wrong] });
  }
}
const longest = (list) => list.reduce((a, b) => (b.length > a.length ? b : a));
const LONGEST = longest([...BANK.keys()]);
const LONG_OPTIONS = [...BANK.values()].flatMap((q) => q.options).sort((a, b) => b.length - a.length).slice(0, 4);

const rid = () => "T" + Math.random().toString(36).slice(2, 6).toUpperCase();
/** The Worker restarts by itself when a file of it changes: one more try before calling it a failure. */
const view = (room, name) => peek(room, "trivia", name).catch(() => sleep(1500).then(() => peek(room, "trivia", name)));
const complaints = (u) => u.errors.filter((e) => !/Failed to load resource|WebSocket/.test(e)).map((e) => e.slice(0, 300));
const body = (page) => page.evaluate(() => document.body.innerText);

const screen = (page) =>
  page.evaluate(() => {
    const t = document.querySelector("[data-trivia]");
    if (!t) return null;
    return {
      phase: t.getAttribute("data-trivia"),
      no: Number(t.getAttribute("data-no")),
      question: document.querySelector("[data-trivia-question]")?.textContent ?? null,
      options: [...document.querySelectorAll(".tv-options [data-option]")].map((o) => ({ text: o.querySelector(".tv-text > span").textContent, state: o.getAttribute("data-state"), who: [...o.querySelectorAll("[data-picker]")].map((p) => p.getAttribute("data-picker")).sort() })),
      right: t.getAttribute("data-right"),
      gain: document.querySelector("[data-trivia-gain]")?.getAttribute("data-trivia-gain") ?? null,
      people: Object.fromEntries([...document.querySelectorAll(".tv-person")].map((p) => [p.getAttribute("data-player"), { score: Number(p.getAttribute("data-score")), in: p.hasAttribute("data-answered") }])),
    };
  });
const at = async (page, phase, no, ms = 25000) => {
  let s;
  await waitFor(async () => (s = await screen(page)) && s.phase === phase && s.no === no, ms, `${phase} ${no}`);
  return s;
};
const optionOf = (s, right) => s.options.findIndex((o) => (o.text === BANK.get(s.question).right) === right);
const click = (page, option) => page.click(`.tv-options [data-option="${option}"]`);
const next = (page) => page.evaluate(() => document.querySelector("[data-trivia-next]:not([disabled])")?.click());
const clickText = (page, re) =>
  page.evaluate((source) => {
    const b = [...document.querySelectorAll("button")].find((x) => new RegExp(source, "i").test(x.innerText) && !x.disabled);
    if (b) b.click();
    return !!b;
  }, re.source);

/** What the reveal shows must be what the server says. */
async function revealMatches(page, room, id) {
  const s = await screen(page);
  const v = await view(room, id);
  if (!s || s.phase !== "reveal" || v.phase !== "reveal" || v.no !== s.no) return null;
  const problems = [];
  if (Number(s.right) !== v.right) problems.push(`certa ${s.right} != ${v.right}`);
  if (s.options[v.right].state !== "right") problems.push("a certa não está destacada");
  s.options.forEach((o, i) => {
    const who = v.players.filter((p) => p.choice === i).map((p) => p.id).sort();
    if (JSON.stringify(o.who) !== JSON.stringify(who)) problems.push(`opção ${i}: ${o.who} != ${who}`);
  });
  for (const p of v.players) if (s.people[p.id]?.score !== p.score) problems.push(`${p.id}: ${s.people[p.id]?.score} != ${p.score}`);
  const mine = v.players.find((p) => p.id === id);
  if (mine && Number(s.gain) !== mine.gain) problems.push(`ganho ${s.gain} != ${mine.gain}`);
  return problems;
}

async function solo({ stack, browser }) {
  suite("Trivia: contra bots, do começo ao fim");
  const u = await newUser(browser, "Lia", { viewport: DESKTOP });
  const { page } = u;
  try {
    await page.goto(`${BASE}/lobby/trivia`, { waitUntil: "domcontentloaded" });
    await waitSel(page, "[data-kit-playbots]", 90000);
    await sleep(500);
    for (const t of ["brasil", "geografia", "historia", "esportes", "comida"]) await page.click(`[data-theme="${t}"]`);
    await page.click('[data-choice="Perguntas"] [data-option="5"]');
    await page.click('[data-choice="Tempo pra responder"] [data-option="20"]');
    await clickText(page, /^3$/);
    await page.click("[data-kit-playbots]");
    await waitSel(page, "[data-trivia]", 60000);
    const room = new URL(page.url()).pathname.split("/").pop();
    const first = await view(room, "Lia");
    check("a sala nasce com 3 bots, 3 temas, 5 perguntas e 20 segundos", first.players.filter((p) => p.bot).length === 3 && first.themes.join() === "ciencia,telas,musica" && first.count === 5 && first.seconds === 20, { ...first, players: first.players.length });

    const asked = [];
    const problems = [];
    let compared = 0;
    for (let no = 1; no <= 5; no++) {
      const s = await at(page, "question", no);
      asked.push(s.question);
      if (!BANK.has(s.question)) problems.push(`pergunta fora do banco: ${s.question}`);
      if (s.right !== null || s.options.some((o) => o.state !== "open" || o.who.length > 0)) problems.push({ no, cedo: s });
      if (no === 5) check("a última pergunta avisa que vale o dobro", await exists(page, "[data-trivia-double]"));
      await sleep(250);
      // question 3 wrong on purpose, 2 and 4 on the keyboard
      const option = optionOf(s, no !== 3);
      if (no === 2) await page.keyboard.press("ABCD"[option].toLowerCase());
      else if (no === 4) await page.keyboard.press(String(option + 1));
      else await click(page, option);
      const locked = await screen(page);
      if (locked.phase === "question" && locked.options[option].state !== "picked") problems.push({ no, travou: locked.options.map((o) => o.state) });
      await click(page, (option + 1) % 4).catch(() => {});
      await at(page, "reveal", no, 25000);
      const diff = await revealMatches(page, room, "Lia");
      if (diff) compared++;
      if (diff?.length) problems.push({ no, diff });
      const v = await view(room, "Lia");
      const me = v.players.find((p) => p.id === "Lia");
      if (v.no === no && v.phase === "reveal" && (me.choice !== option || me.gain > 0 !== (no !== 3))) problems.push({ no, option, me });
      await next(page);
    }
    check(`cinco perguntas: a escolha trava na hora, a certa só aparece no fim, e os pontos são os do servidor (${compared} comparações)`, problems.length === 0 && compared >= 3, problems.slice(0, 3));
    await waitFor(() => body(page).then((t) => /Jogar de novo/.test(t)), 15000, "o fim na tela");
    await sleep(900);
    await shot(page, "trivia-fim-1536x730.png");
    const last = await view(room, "Lia");
    const shown = await body(page);
    check("o fim mostra os pontos de todo mundo e os meus acertos", last.standings.every((x) => shown.includes(x.name) && shown.includes(x.score.toLocaleString("pt-BR"))) && /4 de 5 certas/.test(shown), last.standings);
    await waitFor(() => stack.mock.history.some((h) => h.room_id === `TRIVIA:${room}`), 8000, "o histórico").catch(() => {});
    const row = stack.mock.history.find((h) => h.room_id === `TRIVIA:${room}`);
    const winner = last.standings.find((x) => x.playerId === last.winnerId)?.name ?? "Empate";
    check("histórico gravado com o vencedor e os pontos", !!row && row.winner_name === winner && JSON.stringify(row.players_summary) === JSON.stringify(last.standings.map((x) => ({ name: x.name, score: x.score }))), row);
    await clickText(page, /Jogar de novo/);
    const again = await at(page, "question", 1);
    check("jogar de novo zera o placar e traz outra pergunta", !asked.includes(again.question) && Object.values(again.people).every((p) => p.score === 0), again);
    check("nenhum erro no console", complaints(u).length === 0, complaints(u).slice(0, 3));
  } finally {
    await u.close();
  }
}

/** What is wrong with the screen right now: sideways overflow, things cut off, buttons somebody can't press. */
const measure = (page, selectors) =>
  page.evaluate((sels) => {
    const bad = [];
    const { innerWidth: w, innerHeight: h } = window;
    if (document.documentElement.scrollWidth > w + 1) bad.push(`rola pro lado: ${document.documentElement.scrollWidth} > ${w}`);
    for (const sel of sels) {
      const els = [...document.querySelectorAll(sel)];
      if (els.length === 0) bad.push(`${sel}: não está na tela`);
      els.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > w + 1 || r.top < -1 || r.bottom > h + 1) bad.push(`${sel}[${i}] fora: ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
        if (el.tagName === "BUTTON") {
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!hit || !el.contains(hit)) bad.push(`${sel}[${i}] coberto por ${hit?.className ?? "nada"}`);
          if (r.height < 40 && sel.includes("option")) bad.push(`${sel}[${i}] baixo demais: ${Math.round(r.height)}`);
        }
      });
    }
    const inside = (child, parent) => {
      const c = document.querySelector(child)?.getBoundingClientRect();
      const p = document.querySelector(parent)?.getBoundingClientRect();
      if (c && p && (c.top < p.top - 1 || c.bottom > p.bottom + 1 || c.left < p.left - 1 || c.right > p.right + 1)) bad.push(`${child} não cabe em ${parent}: ${Math.round(c.height)} em ${Math.round(p.height)}`);
    };
    inside(".tv-panel h2", ".tv-panel");
    inside(".tv-ranking ol", ".tv-main");
    const main = document.querySelector(".tv-main")?.getBoundingClientRect();
    const rows = [...document.querySelectorAll(".tv-ranking li")].map((e) => e.getBoundingClientRect());
    if (rows.some((r, k) => r.right > main.right || r.left < main.left || (k > 0 && r.top < rows[k - 1].bottom - 1))) bad.push("linhas da classificação fora do lugar");
    for (const o of document.querySelectorAll(".tv-option")) if (o.scrollWidth > o.clientWidth + 1 || o.scrollHeight > o.clientHeight + 1) bad.push(`texto cortado em "${o.textContent}"`);
    const boxes = [...document.querySelectorAll(".tv-main, .tv-people")].map((e) => e.getBoundingClientRect());
    if (boxes.length === 2 && boxes[1].top < boxes[0].bottom - 1 && boxes[1].left < boxes[0].right - 1) bad.push("o placar passa por cima da pergunta");
    return bad;
  }, selectors);

/**
 * Lets the suite keep the screen in one phase for as long as it needs, at any speed: from the first state of the phase asked
 * for on, the page's messages wait in a queue (the match goes on in the server).
 */
const installHold = (page) =>
  page.evaluateOnNewDocument(() => {
    const queue = [];
    let wanted = null;
    let holding = false;
    window.__hold = (phase) => (wanted = phase);
    window.__held = () => holding;
    window.__release = () => {
      holding = false;
      wanted = null;
      for (const [ws, data] of queue.splice(0)) ws.dispatchEvent(new MessageEvent("message", { data }));
    };
    const Real = window.WebSocket;
    window.WebSocket = class extends Real {
      constructor(...args) {
        super(...args);
        this.addEventListener("message", (e) => {
          if (holding) {
            queue.push([this, e.data]);
            e.stopImmediatePropagation();
          } else if (wanted && typeof e.data === "string" && e.data.includes(`"phase":"${wanted}"`)) holding = true;
        });
      }
    };
  });

async function layout({ browser }) {
  suite("Trivia: 10 pessoas em cada tamanho de tela");
  const u = await newUser(browser, "Nina", { viewport: PHONE });
  const { page } = u;
  /** Stops at the next `phase` and looks at it in every size of screen. */
  const each = async (phase, settle, name, look) => {
    await page.evaluate((p) => window.__hold(p), phase);
    await waitFor(() => page.evaluate(() => window.__held()), 40000, `parar em ${phase}`);
    await sleep(settle);
    const bad = {};
    for (const vp of VIEWPORTS) {
      await page.setViewport(vp);
      await sleep(400);
      const found = await look(vp);
      if (found.length > 0) bad[vp.name] = found;
    }
    check(`${name}: tudo na tela e no lugar em ${VIEWPORTS.length} tamanhos`, Object.keys(bad).length === 0, bad);
    await page.setViewport(PHONE);
    await page.evaluate(() => window.__release());
  };
  try {
    await installHold(page);
    const room = rid();
    await page.goto(`${BASE}/trivia/${room}?bots=9&level=medium&count=10&seconds=10`, { waitUntil: "domcontentloaded" });
    await waitSel(page, "[data-trivia]", 90000);

    await each("ready", 300, "prepare-se", async (vp) => {
      await shot(page, `trivia-preparese-${vp.name}.png`);
      return measure(page, [".tv-ready", ".tv-ready h2", ".tv-person"]);
    });
    const parts = [".tv-options button", ".tv-panel", ".tv-person"];
    await each("question", 400, `pergunta, também a mais comprida do banco (${LONGEST.length} letras)`, async (vp) => {
      await shot(page, `trivia-pergunta-${vp.name}.png`);
      const plain = await measure(page, [...parts, "[data-kit-timer]"]);
      // the worst case of the bank, written over what is on screen
      const before = await page.evaluate((q, options) => {
        const nodes = [document.querySelector("[data-trivia-question]"), ...document.querySelectorAll(".tv-options .tv-text > span:first-child")].map((e) => e.firstChild);
        const old = nodes.map((t) => t.nodeValue);
        nodes.forEach((t, k) => (t.nodeValue = [q, ...options][k]));
        return old;
      }, LONGEST, LONG_OPTIONS);
      const long = await measure(page, [...parts, "[data-kit-timer]"]);
      await shot(page, `trivia-longa-${vp.name}.png`);
      await page.evaluate((old) => {
        [document.querySelector("[data-trivia-question]"), ...document.querySelectorAll(".tv-options .tv-text > span:first-child")].forEach((e, k) => (e.firstChild.nodeValue = old[k]));
      }, before);
      return [...plain, ...long.map((x) => `comprida: ${x}`)];
    });

    // a question I answer right, to see everybody's choices with mine among them
    await waitFor(async () => {
      const s = await screen(page);
      if (s?.phase !== "question" || s.options.some((o) => o.state !== "open")) return false;
      await click(page, optionOf(s, true));
      return true;
    }, 40000, "uma pergunta pra responder");
    await each("reveal", 2200, "resposta", async (vp) => {
      await shot(page, `trivia-resposta-${vp.name}.png`);
      return measure(page, [...parts, "[data-trivia-next]", ".tv-pickers"]);
    });
    await each("ranking", 1600, "classificação", async (vp) => {
      await shot(page, `trivia-classificacao-${vp.name}.png`);
      return measure(page, [".tv-ranking li", "[data-trivia-next]"]);
    });
    check("nenhum erro no console", complaints(u).length === 0, complaints(u).slice(0, 3));
  } finally {
    await u.close();
  }
}

async function trio({ stack, browser }) {
  suite("Trivia: três pessoas e alguém assistindo");
  const room = rid();
  const url = `${BASE}/trivia/${room}`;
  const [ana, bia] = [await newUser(browser, "Ana", { viewport: DESKTOP }), await newUser(browser, "Bia", { viewport: PHONE })];
  let zeca;
  let caio;
  try {
    await ana.page.goto(url, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, "[data-kit-lobby]", 60000);
    await bia.page.goto(url, { waitUntil: "domcontentloaded" });
    await waitSel(bia.page, "[data-kit-lobby]", 60000);
    caio = rawPlayer(room, "trivia", "Caio");
    await caio.waitFor((v) => v.players.length === 3, 15000, "os três na sala");

    for (const t of ["geografia", "historia", "ciencia", "esportes", "telas", "comida"]) await ana.page.click(`[data-theme="${t}"]`);
    await ana.page.click('[data-choice="Perguntas"] [data-option="5"]');
    await ana.page.click('[data-choice="Tempo pra responder"] [data-option="10"]');
    await caio.waitFor((v) => v.themes.join() === "brasil,musica" && v.count === 5 && v.seconds === 10, 5000, "os ajustes");
    const lobbyBia = await bia.page.evaluate(() => ({ themes: [...document.querySelectorAll("[data-theme]")].map((b) => [b.getAttribute("data-theme"), b.disabled]), start: !!document.querySelector("[data-kit-start]") }));
    check("os ajustes do host aparecem pros outros, que não mexem neles", JSON.stringify(lobbyBia) === JSON.stringify({ themes: [["brasil", true], ["musica", true]], start: false }), lobbyBia);
    await ana.page.click('[data-theme="brasil"]');
    await sleep(300);
    check("o último tema não dá pra desmarcar", await ana.page.$eval('[data-theme="musica"]', (b) => b.disabled));
    await ana.page.click('[data-theme="brasil"]');
    await caio.waitFor((v) => v.themes.length === 2, 5000, "os dois temas");
    await ana.page.evaluate(() => document.querySelector(".space-y-4 [data-themes]")?.scrollIntoView({ block: "center" }));
    await shot(ana.page, "trivia-sala-1536x730.png");
    await bia.page.setViewport(SMALL);
    await shot(bia.page, "trivia-sala-360x650.png");
    await bia.page.setViewport(PHONE);

    await ana.page.click("[data-kit-start]");
    zeca = await newUser(browser, "Zeca", { viewport: DESKTOP });
    await zeca.page.goto(url, { waitUntil: "domcontentloaded" });

    const asked = [];
    // 1: everybody answers; until then nobody knows what the others chose
    let s = await at(ana.page, "question", 1);
    asked.push(s.question);
    const t0 = Date.now();
    const right = optionOf(s, true);
    await click(ana.page, right);
    await waitFor(async () => (await screen(bia.page))?.people.Ana?.in, 5000, "a Bia ver que a Ana respondeu");
    const secret = await screen(bia.page);
    check("a Bia vê que a Ana respondeu, mas não o quê nem qual é a certa", secret.phase === "question" && secret.right === null && secret.options.every((o) => o.state === "open" && o.who.length === 0) && caio.view.right === null && caio.view.players.every((p) => p.id === "Caio" || p.choice === null), secret);
    await click(bia.page, (right + 1) % 4);
    caio.send({ type: "answer", no: 1, option: right });
    await at(ana.page, "reveal", 1, 9000);
    check("fecha assim que os três respondem, sem esperar os 10 segundos", Date.now() - t0 < 6000, Date.now() - t0);
    const diffs = [await revealMatches(ana.page, room, "Ana"), await revealMatches(bia.page, room, "Bia")];
    check("na resposta, cada escolha e os pontos são os do servidor nas duas telas", diffs.every((d) => d === null || d.length === 0) && diffs.some(Boolean), diffs);
    const r1 = caio.view;
    check("quem respondeu antes ganhou mais, e quem errou não ganhou nada", r1.players.find((p) => p.id === "Ana").gain > r1.players.find((p) => p.id === "Caio").gain && r1.players.find((p) => p.id === "Bia").gain === 0, r1.players.map((p) => [p.id, p.gain, p.ms]));

    // everybody presses Continuar: the ranking is skipped
    await next(ana.page);
    await next(bia.page);
    caio.send({ type: "next", no: 1 });
    await caio.waitFor((v) => v.no === 2, 3000, "a segunda pergunta");
    check("os três tocam em Continuar e a próxima vem na hora", caio.view.phase === "ready", caio.view.phase);

    // 2: the watcher; Bia reloads after answering; Caio lets the time run out
    s = await at(ana.page, "question", 2);
    asked.push(s.question);
    const pick = optionOf(s, true);
    await click(bia.page, pick);
    await waitFor(async () => (await view(room, "Bia")).players.find((p) => p.id === "Bia").choice === pick, 4000, "a resposta da Bia").catch(() => {});
    await bia.page.reload({ waitUntil: "domcontentloaded" });
    let back;
    await waitFor(async () => (back = await screen(bia.page))?.options.length === 4, 15000, "a Bia de volta");
    check("recarregar no meio mantém a minha resposta, travada", back.no === 2 && ["picked", "right"].includes(back.options[pick].state), back.options);
    const watching = await screen(zeca.page);
    check("quem assiste vê a pergunta e não pode responder", (await exists(zeca.page, "[data-kit-watching]")) && !!watching.question && watching.right === null && (await zeca.page.$$eval(".tv-options button", (b) => b.every((x) => x.getAttribute("aria-disabled") === "true"))), watching);
    await click(ana.page, optionOf(s, false)).catch(() => {});
    await shot(zeca.page, "trivia-assistindo-1536x730.png");
    await at(ana.page, "reveal", 2, 15000);
    await caio.waitFor((v) => v.phase === "reveal" && v.no === 2, 4000, "a resposta da segunda");
    const c2 = caio.view.players.find((p) => p.id === "Caio");
    check("quem não respondeu fica sem pontos quando o tempo acaba", c2.choice === null && c2.gain === 0 && c2.streak === 0, c2);
    caio.send({ type: "answer", no: 2, option: 0 });
    await sleep(400);
    check("resposta atrasada é recusada", caio.errors.includes("too_late"), caio.errors);

    // to the end: Ana gets everything right
    for (let no = 3; no <= 5; no++) {
      for (const p of [ana.page, bia.page]) await next(p);
      caio.send({ type: "next", no: no - 1 });
      s = await at(ana.page, "question", no);
      asked.push(s.question);
      await click(ana.page, optionOf(s, true));
      await at(bia.page, "question", no, 3000).then(() => click(bia.page, optionOf(s, false))).catch(() => {});
      caio.send({ type: "answer", no, option: optionOf(s, false) });
      await at(ana.page, "reveal", no, 15000);
    }
    check("as cinco perguntas são diferentes", new Set(asked).size === 5, asked);
    await waitFor(() => body(ana.page).then((t) => /Você venceu!/.test(t)), 15000, "a vitória na tela");
    await sleep(600);
    await shot(ana.page, "trivia-vitoria-1536x730.png");
    await shot(bia.page, "trivia-fim-412x780.png");
    check("a Bia vê em que lugar ficou, e quem assistia vê quem venceu", /Você ficou em [23]º lugar/.test(await body(bia.page)) && /Ana venceu/.test(await body(zeca.page)));
    await waitFor(() => stack.mock.history.some((h) => h.room_id === `TRIVIA:${room}`), 8000, "o histórico").catch(() => {});
    check("histórico com a Ana vencedora", stack.mock.history.find((h) => h.room_id === `TRIVIA:${room}`)?.winner_name === "Ana");

    // the answers never travelled in the site's JavaScript
    const leaked = await ana.page.evaluate(async (words) => {
      const urls = performance.getEntriesByType("resource").map((r) => r.name).filter((n) => /_next\/.*\.js/.test(n));
      const found = [];
      let game = false;
      for (const u of urls) {
        const code = await fetch(u).then((r) => r.text()).catch(() => "");
        if (code.includes("data-trivia-question")) game = true;
        for (const w of words) if (code.includes(w)) found.push([w, u]);
      }
      return { files: urls.length, game, found };
    }, ["Valentina Tereshkova", "Adoniran Barbosa", "Quem quer a certa"]);
    check(`o banco de perguntas não está no JavaScript do site (${leaked.files} arquivos)`, leaked.found.length === 0 && leaked.game, leaked);

    await clickText(bia.page, /Voltar para a sala/);
    await waitSel(ana.page, "[data-kit-start]", 10000);
    await waitFor(() => exists(ana.page, "[data-kit-start]:not([disabled])"), 5000, "poder começar");
    await ana.page.click("[data-kit-start]");
    const again = await at(ana.page, "question", 1);
    check("revanche: mesmos ajustes, placar zerado e outra pergunta", !asked.includes(again.question) && caio.view.themes.join() === "brasil,musica" && caio.view.count === 5 && caio.view.players.every((p) => p.score === 0), again.question);
    const errors = [ana, bia, zeca].flatMap(complaints);
    check("nenhum erro no console", errors.length === 0, errors.slice(0, 3));
  } finally {
    caio?.ws.terminate();
    await Promise.all([ana, bia, zeca].map((u) => u?.close().catch(() => {})));
  }
}

module.exports = async function trivia(ctx) {
  await Promise.all([solo(ctx), layout(ctx)]);
  await trio(ctx);
};

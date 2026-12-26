// "cara-edge" suite: the corners of Cara a Cara that the main "cara" suite does not walk through, hunting for bugs.
// Three people, each in their own Chrome, through the screen, checked against the server:
//   • joining by typing a room code (lower case, with stray spaces) on the game page;
//   • a third person in a full lobby only watches, and takes the seat when the host kicks someone; the kicked
//     person sees the "removed" screen; the host leaving hands the crown to the other player;
//   • the question box (too short, too long, suggestion chips), cancelling a guess, a reload while a question waits
//     for its answer (on both sides), both players tapping the "out loud" buttons at the same moment;
//   • flipping cards and "Desvirar todas", a free-guess miss flipping that card, guessing the same card again;
//   • someone opening the room mid round only watches (no secret, no buttons, clicks do nothing);
//   • reactions reaching the other screen, the rules dialog, the questions log on a phone;
//   • a player dropping and coming back (the banner on the other screen comes and goes);
//   • "ready" from only one player, the round end counting down on its own, the round end on a small phone;
//   • the rematch going back to the lobby and a second match starting, the history row of the first;
//   • the host removing the test robot and calling it again.
//   node e2e/run.cjs cara-edge

const { BASE, suite, check, newUser, waitSel, sleep, shot, peek, waitFor } = require("../kit.cjs");

const DESKTOP = { width: 1536, height: 730 };
const PHONE = { width: 412, height: 780 };
const SMALL = { width: 360, height: 650 };

const rid = () => "E" + Math.random().toString(36).slice(2, 5).toUpperCase();
const view = (room, name) => peek(room, "cara", name);
const attr = (page, sel, name) => page.$eval(sel, (e, n) => e.getAttribute(n), name).catch(() => null);
const exists = (page, sel) => page.$(sel).then(Boolean);
const card = (id) => `[data-cara-board] [data-cara-card="${id}"]`;
const realErrors = (u) => u.errors.filter((e) => !/Failed to load resource|favicon|WebSocket|ERR_/.test(e));
const phaseOf = async (page) => ((await page.$("[data-cara-lobby]")) ? "lobby" : attr(page, "[data-cara-phase]", "data-cara-phase"));
const soft = (p) => p.then(() => true).catch(() => false);

async function waitPhase(users, phase, ms = 60000) {
  for (const u of users) await waitFor(async () => (await phaseOf(u.page)) === phase, ms, `${u.name} na fase "${phase}"`);
}

async function clickWhenReady(page, sel, ms = 10000) {
  await waitFor(() => page.$eval(sel, (e) => !e.disabled).catch(() => false), ms, `${sel} habilitado`);
  await page.$eval(sel, (e) => e.scrollIntoView({ block: "center" }));
  await page.click(sel);
}

/** Clicks the first button whose text (or aria-label) contains `label`. */
async function clickButton(page, label, ms = 10000) {
  await waitFor(
    () => page.evaluate((l) => [...document.querySelectorAll("button")].some((b) => !b.disabled && ((b.textContent || "").includes(l) || b.getAttribute("aria-label") === l)), label),
    ms,
    `o botão "${label}"`
  );
  await page.evaluate((l) => {
    const b = [...document.querySelectorAll("button")].find((x) => !x.disabled && ((x.textContent || "").includes(l) || x.getAttribute("aria-label") === l));
    b.scrollIntoView({ block: "center" });
    b.click();
  }, label);
}

const statusText = (page) => page.$$eval("[data-cara-status]", (els) => (els.length ? els[els.length - 1].textContent : ""));
const pageHas = (page, text) => page.evaluate((t) => document.body.innerText.includes(t), text);

async function typeQuestion(page, text) {
  await waitSel(page, "[data-cara-ask-input]", 15000);
  await page.click("[data-cara-ask-input]", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  if (text) await page.type("[data-cara-ask-input]", text, { delay: 0 });
}

/** Whose turn it is now, as people (`users` maps the player id to its person). */
async function turnPair(room, users) {
  const v = await view(room, Object.keys(users)[0]);
  const asker = users[v.turnId];
  const other = Object.values(users).find((u) => u !== asker);
  return { v, asker, other };
}

/** Opens the guess mode through the screen; when it does not open, says why (screenshot, server view, what the click hit). */
async function openGuess(user, room, label) {
  // The previous guess's confirmation fades out over the board for a moment: a click then lands on it.
  await waitFor(async () => !(await exists(user.page, "[data-cara-guess-dialog]")), 5000, "a confirmação sumir").catch(() => {});
  await clickWhenReady(user.page, "[data-cara-guess-open]", 15000);
  if (await soft(waitSel(user.page, "[data-cara-guessing]", 5000))) return;
  await shot(user.page, `cara-edge-falha-chute-${label}.png`).catch(() => {});
  const v = await view(room, user.name).catch(() => null);
  const dom = await user.page.evaluate(() => {
    const b = document.querySelector("[data-cara-guess-open]");
    if (!b) return { button: "não existe", status: document.querySelector("[data-cara-status]")?.textContent };
    const r = b.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { box: [r.left, r.top, r.width, r.height].map(Math.round), hit: hit && hit.outerHTML.slice(0, 120), status: document.querySelector("[data-cara-status]")?.textContent, dialog: !!document.querySelector("[data-cara-guess-dialog]") };
  });
  console.log("chute não abriu:", label, JSON.stringify({ turn: v && v.turnId, step: v && v.step, phase: v && v.phase, dom }));
  throw new Error(`o modo de chute não abriu (${label})`);
}

/** The button at the centre of `sel` is really what a click there hits (nothing covers it) and it is on screen. */
const reachable = (page, sel) =>
  page.$eval(sel, (el) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return r.bottom <= window.innerHeight && r.right <= window.innerWidth && r.top >= 0 && !!hit && (hit === el || el.contains(hit));
  }).catch(() => false);

module.exports = async function caraEdge({ browser, stack }) {
  const alice = await newUser(browser, "Alice");
  const bruno = await newUser(browser, "Bruno");
  const carla = await newUser(browser, "Carla");
  const everyone = [alice, bruno, carla];
  try {
    // ── join by code ───────────────────────────────────────────────────────
    suite("Cara a Cara (cantos): entrar pelo código");
    const room = rid();
    await alice.page.goto(`${BASE}/lobby/cara`, { waitUntil: "domcontentloaded" });
    await waitSel(alice.page, "#cara-code", 90000);
    await alice.page.type("#cara-code", ` ${room.toLowerCase()} `);
    const typed = await alice.page.$eval("#cara-code", (e) => e.value);
    check("o código digitado em minúsculas aparece em maiúsculas", typed.trim() === room, typed);
    await Promise.all([alice.page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}), alice.page.keyboard.press("Enter")]);
    const joinedUrl = alice.page.url();
    check("entrar com espaços sobrando no código abre a sala certa (/cara/CÓDIGO)", joinedUrl.endsWith(`/cara/${room}`), joinedUrl);
    if (!joinedUrl.endsWith(`/cara/${room}`)) await alice.page.goto(`${BASE}/cara/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(alice.page, "[data-cara-lobby]", 90000);
    let v = await view(room, "Alice");
    check("quem entra pelo código numa sala nova vira host, com o baralho Pokémon", v.hostId === "Alice" && v.deck === "pokemon", { host: v.hostId, deck: v.deck });

    // ── watcher, kick, leave ───────────────────────────────────────────────
    suite("Cara a Cara (cantos): sala cheia, expulsar e sair");
    await bruno.page.goto(`${BASE}/cara/${room}`, { waitUntil: "domcontentloaded" });
    await waitFor(async () => (await view(room, "Alice")).players.length === 2, 60000, "Bruno sentar");
    await carla.page.goto(`${BASE}/cara/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(carla.page, "[data-cara-lobby]", 90000);
    const watching = await soft(waitFor(() => pageHas(carla.page, "Você está só assistindo"), 10000, "o aviso de quem assiste"));
    check("a terceira pessoa numa sala cheia vê que só está assistindo", watching);
    check("ela não pega lugar de ninguém", (await view(room, "Alice")).players.map((p) => p.id).join() === "Alice,Bruno");
    await clickWhenReady(alice.page, '[data-cara-kick="Bruno"]');
    const kickedScreen = await soft(waitFor(() => pageHas(bruno.page, "O host removeu você da sala."), 10000, "a tela de expulso"));
    check("quem foi expulso vê a tela de removido, com o botão de voltar", kickedScreen && (await pageHas(bruno.page, "Voltar ao menu do Cara a Cara")));
    await shot(bruno.page, "cara-edge-expulso-1536x730.png");
    const carlaSeated = await soft(waitFor(async () => (await view(room, "Alice")).players.some((p) => p.id === "Carla"), 8000, "Carla sentar"));
    check("quem estava assistindo pega a vaga que abriu", carlaSeated, (await view(room, "Alice")).players.map((p) => p.id));
    check("e a tela dela não fica presa em 'Entrando na sala…'", !(await pageHas(carla.page, "Entrando na sala")));
    await shot(carla.page, "cara-edge-vaga-1536x730.png");
    // The host leaves through "Sair": the crown goes to the one who stays.
    await clickButton(alice.page, "Sair");
    await soft(alice.page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 20000 }));
    check("'Sair' leva o host de volta ao menu do Cara a Cara", alice.page.url().endsWith("/lobby/cara"), alice.page.url());
    const handed = await soft(waitFor(async () => (await view(room, "Carla")).hostId === "Carla", 8000, "Carla virar host"));
    v = await view(room, "Carla");
    check("quando o host sai, quem fica vira host", handed && v.players.map((p) => p.id).join() === "Carla", { host: v.hostId, players: v.players.map((p) => p.id) });
    check("e a tela da nova host mostra os botões de host", await soft(waitSel(carla.page, '[data-cara-bestof="1"]:not([disabled])', 8000)));
    await alice.page.goto(`${BASE}/cara/${room}`, { waitUntil: "domcontentloaded" });
    await waitFor(async () => (await view(room, "Carla")).players.length === 2, 60000, "Alice voltar");
    v = await view(room, "Carla");
    check("quem saiu e volta pelo link senta de novo, sem tirar o host de quem ficou", v.hostId === "Carla" && v.players.map((p) => p.id).join() === "Carla,Alice", { host: v.hostId, players: v.players.map((p) => p.id) });

    // ── the match: question box, cancel, reload mid question ───────────────
    suite("Cara a Cara (cantos): caixa de pergunta, cancelar chute, recarregar");
    await clickWhenReady(carla.page, '[data-cara-guessmode="free"]');
    await waitFor(async () => (await view(room, "Alice")).guessMode === "free", 8000, "chute livre");
    await clickWhenReady(carla.page, "[data-cara-start]");
    const players = { Carla: carla, Alice: alice };
    await waitPhase([carla, alice], "playing");
    let { v: tv, asker, other } = await turnPair(room, players);
    await typeQuestion(asker.page, "oi");
    check("pergunta com menos de 3 letras não pode ser enviada", await asker.page.$eval("[data-cara-ask-submit]", (b) => b.disabled));
    await typeQuestion(asker.page, "   ");
    check("só espaços também não", await asker.page.$eval("[data-cara-ask-submit]", (b) => b.disabled));
    await typeQuestion(asker.page, "x".repeat(200));
    const long = await asker.page.$eval("[data-cara-ask-input]", (e) => e.value.length);
    check("a caixa corta a pergunta em 140 letras", long === 140, long);
    const chip = await asker.page.$eval("[data-cara-asking] .cara-chips button", (b) => {
      b.click();
      return b.textContent;
    });
    await sleep(200);
    check("uma sugestão clicada vai pra caixa", (await asker.page.$eval("[data-cara-ask-input]", (e) => e.value)) === chip, chip);
    await clickWhenReady(asker.page, "[data-cara-guess-open]");
    check("'Chutar' abre o modo de chute", await soft(waitSel(asker.page, "[data-cara-guessing]", 5000)));
    await clickButton(asker.page, "Cancelar chute");
    const backToAsk = await soft(waitSel(asker.page, "[data-cara-asking]", 5000));
    check("'Cancelar chute' volta pra pergunta sem chutar nada", backToAsk && (await view(room, "Alice")).questions.length === 0 && (await view(room, "Alice")).turnId === tv.turnId);
    // Ask, and the one who must answer reloads before answering.
    await typeQuestion(asker.page, "Tem asas?");
    await clickWhenReady(asker.page, "[data-cara-ask-submit]");
    await waitFor(async () => (await view(room, "Alice")).step === "answer", 8000, "a pergunta chegar");
    await other.page.reload({ waitUntil: "domcontentloaded" });
    const answerBack = await soft(waitSel(other.page, '[data-cara-answer="no"]', 60000));
    check("quem recarrega antes de responder volta com a pergunta e os botões de resposta", answerBack && (await pageHas(other.page, "Tem asas?")));
    await asker.page.reload({ waitUntil: "domcontentloaded" });
    check("quem perguntou e recarrega volta esperando a resposta", await soft(waitSel(asker.page, "[data-cara-waiting]", 60000)));
    await clickWhenReady(other.page, '[data-cara-answer="no"]', 15000);
    await waitFor(async () => (await view(room, "Alice")).step === "ask", 8000, "a resposta chegar");
    v = await view(room, "Alice");
    check("a resposta vale uma vez só e a vez passa", v.questions.length === 1 && v.questions[0].answer === "no" && v.turnId === other.name, { q: v.questions, turn: v.turnId });

    // ── both tap the "out loud" buttons at once ────────────────────────────
    suite("Cara a Cara (cantos): os dois tocam 'por voz' ao mesmo tempo");
    ({ v: tv, asker, other } = await turnPair(room, players));
    await waitSel(asker.page, "[data-cara-aloud-asked]", 15000);
    await waitSel(other.page, "[data-cara-aloud-answered]", 15000);
    await Promise.all([asker.page.click("[data-cara-aloud-asked]"), other.page.click("[data-cara-aloud-answered]")]);
    await sleep(1500);
    v = await view(room, "Alice");
    check("dois toques ao mesmo tempo passam a vez uma vez só", v.questions.length === tv.questions.length + 1 && v.turnId === other.name, { before: tv.questions.length, after: v.questions.length, turn: v.turnId });

    // ── flips and "Desvirar todas" ────────────────────────────────────────
    suite("Cara a Cara (cantos): virar cartas e 'Desvirar todas'");
    ({ v: tv, asker, other } = await turnPair(room, players));
    const mine = await view(room, asker.name);
    const theirs = await view(room, other.name);
    const flipIds = mine.board.filter((id) => id !== mine.mySecret && id !== theirs.mySecret).slice(0, 3);
    for (const id of flipIds) await clickWhenReady(asker.page, card(id));
    await waitFor(async () => (await view(room, asker.name)).myDown.length === 3, 8000, "3 cartas viradas").catch(() => {});
    check("três cliques viram três cartas no servidor", (await view(room, asker.name)).myDown.length === 3);
    check("e o outro só vê a contagem (27 de pé)", (await view(room, other.name)).players.find((p) => p.id === asker.name).standing === 27);
    await shot(asker.page, "cara-edge-antes-desvirar-1536x730.png");
    const resetBox = await asker.page.$eval("[data-cara-reset]", (e) => {
      const r = e.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), hit: hit && (hit.closest("button") || hit).outerHTML.slice(0, 80) };
    });
    await clickWhenReady(asker.page, "[data-cara-reset]");
    await waitFor(async () => (await view(room, asker.name)).myDown.length === 0, 8000, "desvirar").catch(() => {});
    // the screen follows the server a few milliseconds later
    await waitFor(() => asker.page.$$eval('[data-cara-board] [data-down="true"]', (c) => c.length === 0), 3000, "a tela desvirar").catch(() => {});
    const downOnScreen = await asker.page.$$eval('[data-cara-board] [data-down="true"]', (c) => c.length);
    const afterReset = await view(room, asker.name);
    check("'Desvirar todas' levanta tudo, no servidor e na tela", afterReset.myDown.length === 0 && downOnScreen === 0, { downOnScreen, server: afterReset.myDown.length, turn: afterReset.turnId, asker: asker.name, questions: afterReset.questions.length, resetBox });
    await shot(asker.page, "cara-edge-depois-desvirar-1536x730.png");

    // ── free guess: a miss, then the same card again ───────────────────────
    suite("Cara a Cara (cantos): chute livre errado e chute repetido");
    const missId = flipIds[0];
    await openGuess(asker, room, "erro");
    await clickWhenReady(asker.page, card(missId));
    await clickWhenReady(asker.page, "[data-cara-guess-confirm]");
    await waitFor(async () => (await view(room, "Alice")).turnId === other.name, 8000, "a vez passar depois do erro");
    v = await view(room, asker.name);
    check("o erro no chute livre passa a vez e fica no registro", v.phase === "playing" && v.questions.at(-1).answer === "miss" && v.questions.at(-1).characterId === missId);
    check("e vira a carta errada pra quem chutou", v.myDown.includes(missId) && (await attr(asker.page, card(missId), "data-down")) === "true");
    // Pass the turn back (out loud) and guess the very same card.
    await clickWhenReady(other.page, "[data-cara-aloud-asked]", 15000);
    await waitFor(async () => (await view(room, "Alice")).turnId === asker.name, 8000, "a vez voltar");
    await openGuess(asker, room, "repetido");
    await clickWhenReady(asker.page, card(missId));
    const canConfirm = await soft(waitSel(asker.page, "[data-cara-guess-confirm]", 2000));
    let repeatNotice = "";
    if (canConfirm) {
      await clickWhenReady(asker.page, "[data-cara-guess-confirm]");
      await soft(waitFor(async () => (await statusText(asker.page)).includes("já chutou"), 5000, "o aviso de chute repetido"));
      repeatNotice = await statusText(asker.page);
    }
    v = await view(room, "Alice");
    check("chutar de novo o mesmo personagem não conta (o servidor recusa e a vez continua)", v.turnId === asker.name && v.phase === "playing" && v.questions.filter((q) => q.answer === "miss").length === 1);
    check("e a tela avisa por quê (ou nem deixa escolher a carta)", !canConfirm || repeatNotice.includes("Você já chutou esse personagem"), repeatNotice);
    if (await exists(asker.page, "[data-cara-guessing]")) await clickButton(asker.page, "Cancelar chute").catch(() => {});

    // ── someone opens the room mid round ───────────────────────────────────
    suite("Cara a Cara (cantos): quem entra no meio da rodada só assiste");
    await bruno.page.goto(`${BASE}/cara/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(bruno.page, "[data-cara-board] [data-cara-card]", 90000);
    await sleep(600);
    const bv = await view(room, "Bruno");
    check("ele não entra na partida e não recebe segredo nenhum", !bv.players.some((p) => p.id === "Bruno") && bv.mySecret === null && bv.secrets === null && bv.myDown.length === 0);
    check("a tela mostra 'assistindo' e nenhum botão de jogo", (await pageHas(bruno.page, "assistindo")) && !(await exists(bruno.page, "[data-cara-ask-input]")) && !(await exists(bruno.page, "[data-cara-answer]")) && !(await exists(bruno.page, "[data-cara-guess-open]")) && !(await exists(bruno.page, "[data-cara-secret]")));
    await bruno.page.click(card(bv.board[5])).catch(() => {});
    await sleep(500);
    check("clicar numa carta assistindo não vira nada", (await bruno.page.$$eval('[data-cara-board] [data-down="true"]', (c) => c.length)) === 0 && (await view(room, "Alice")).players.every((p) => p.standing >= 29));
    await shot(bruno.page, "cara-edge-assistindo-1536x730.png");

    // ── reactions, rules, the log on a phone ───────────────────────────────
    suite("Cara a Cara (cantos): reações, regras e registro no celular");
    await clickButton(carla.page, "Reações");
    const emoji = await carla.page.evaluate(() => {
      const panel = [...document.querySelectorAll("button")].filter((b) => /^\p{Extended_Pictographic}/u.test((b.textContent || "").trim()) && !b.getAttribute("aria-label"));
      const b = panel[0];
      const e = b.textContent.trim();
      b.click();
      return e;
    });
    const seen = await soft(waitFor(() => alice.page.$eval('[data-cara-tile="Carla"]', (t, e) => t.textContent.includes(e), emoji), 4000, "a reação chegar"));
    check("a reação aparece em cima de quem mandou, na tela do outro", seen, emoji);
    await clickButton(alice.page, "Regras");
    check("o botão de ajuda abre as regras", await soft(waitFor(() => pageHas(alice.page, "Sim, pergunta de novo"), 5000, "as regras")));
    await clickButton(alice.page, "Fechar");
    check("e 'Fechar' fecha", await soft(waitFor(async () => !(await pageHas(alice.page, "Sim, pergunta de novo")), 5000, "fechar as regras")));
    await alice.page.setViewport(PHONE);
    await sleep(700);
    await clickWhenReady(alice.page, "[data-cara-log-open]");
    await waitSel(alice.page, "[data-cara-log]", 5000);
    await sleep(400);
    const logCount = await alice.page.$eval("[data-cara-log] [data-cara-questions]", (l) => l.children.length).catch(() => 0);
    const total = (await view(room, "Alice")).questions.length;
    check("no celular, 'Perguntas (n)' abre o registro com tudo da rodada", logCount === total, { logCount, total });
    check("o registro cabe na tela", await alice.page.$eval("[data-cara-log]", (e) => e.getBoundingClientRect().bottom <= window.innerHeight && e.getBoundingClientRect().right <= window.innerWidth));
    await shot(alice.page, "cara-edge-registro-412x780.png");
    await alice.page.keyboard.press("Escape");
    await alice.page.mouse.click(5, 5);
    await sleep(400);
    await alice.page.setViewport(DESKTOP);

    // ── a player drops and comes back ──────────────────────────────────────
    suite("Cara a Cara (cantos): cair e voltar");
    // Leaving to another address in the same tab: Chrome may keep the page frozen in its back/forward cache, and
    // the room must still see the player go (the socket is closed on the way out).
    await alice.page.evaluate(() => {
      window.__sameHeap = true;
    });
    await alice.page.goto("about:blank");
    const away = await soft(waitSel(carla.page, "[data-cara-away]", 15000));
    const awayServer = (await view(room, "Carla")).players.find((p) => p.id === "Alice");
    await shot(carla.page, "cara-edge-outro-caiu-1536x730.png");
    check("quando o outro cai, o servidor marca como fora", awayServer && awayServer.connected === false, awayServer);
    check("e a tela do outro mostra o aviso de espera", away);
    check("e o quadro de quem caiu diz 'desconectado'", await carla.page.$eval('[data-cara-tile="Alice"]', (t) => t.textContent.includes("desconectado")).catch(() => false));
    // Back with the browser's Back button (from the cache when Chrome kept the page, otherwise a fresh load).
    await alice.page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
    const fromCache = await alice.page.evaluate(() => window.__sameHeap === true).catch(() => false);
    await waitSel(alice.page, "[data-cara-board] [data-cara-card]", 90000);
    const cleared = await soft(waitFor(async () => !(await exists(carla.page, "[data-cara-away]")), 15000, "o aviso sumir"));
    const backFlag = (await view(room, "Carla")).players.find((p) => p.id === "Alice").connected;
    check(`voltando pelo botão Voltar (${fromCache ? "página guardada pelo Chrome" : "página recarregada"}), ele reconecta e o aviso some`, cleared && backFlag === true, { cleared, backFlag });
    check("e continua com o mesmo segredo", (await attr(alice.page, "[data-cara-secret]", "data-cara-secret")) === (await view(room, "Alice")).mySecret);

    // ── round end: ready from one, the countdown, a small phone ───────────
    suite("Cara a Cara (cantos): fim da rodada");
    ({ asker, other } = await turnPair(room, players));
    const target = (await view(room, other.name)).mySecret;
    await waitFor(async () => !(await exists(asker.page, "[data-cara-guessing]")), 3000, "sem chute aberto").catch(() => {});
    await openGuess(asker, room, "fim-da-rodada");
    await clickWhenReady(asker.page, card(target));
    await clickWhenReady(asker.page, "[data-cara-guess-confirm]");
    await waitPhase([carla, alice], "round_end", 15000);
    await carla.page.setViewport(SMALL);
    await sleep(800);
    check("no celular pequeno, 'Próxima rodada' aparece e dá pra clicar", await reachable(carla.page, "[data-cara-ready]"));
    await shot(carla.page, "cara-edge-fim-rodada-360x650.png");
    await carla.page.click("[data-cara-ready]");
    await sleep(300);
    v = await view(room, "Alice");
    check("um 'pronto' só não avança a rodada", v.phase === "round_end" ? v.ready.includes("Carla") && !v.ready.includes("Alice") : v.roundNo === 2, { phase: v.phase, ready: v.ready });
    check("o botão de quem já está pronto fica desligado", (await carla.page.$eval("[data-cara-ready]", (b) => b.disabled).catch(() => true)) === true);
    const advanced = await soft(waitFor(async () => (await view(room, "Alice")).roundNo === 2, 15000, "a rodada 2 começar sozinha"));
    check("sem o segundo 'pronto', a contagem acaba e a rodada 2 começa sozinha", advanced);
    await carla.page.setViewport(DESKTOP);

    // ── finish, rematch, a second match ────────────────────────────────────
    suite("Cara a Cara (cantos): revanche");
    const historyBefore = stack.mock.history.length;
    for (let i = 0; i < 4; i++) {
      v = await view(room, "Alice");
      if (v.phase === "game_over") break;
      if (v.phase === "round_end") {
        await waitFor(async () => (await view(room, "Alice")).phase !== "round_end", 20000, "a próxima rodada");
        continue;
      }
      await waitPhase([carla, alice], "playing", 20000);
      ({ asker, other } = await turnPair(room, players));
      const secret = (await view(room, other.name)).mySecret;
      await waitFor(async () => !(await exists(asker.page, "[data-cara-roundend]")), 6000, "o fim da rodada sumir").catch(() => {});
      await openGuess(asker, room, `revanche-${i}`);
      await clickWhenReady(asker.page, card(secret));
      await clickWhenReady(asker.page, "[data-cara-guess-confirm]");
      await waitFor(async () => ["round_end", "game_over"].includes((await view(room, "Alice")).phase), 10000, "a rodada acabar");
    }
    await waitPhase([carla, alice], "game_over", 30000);
    const over = await view(room, "Alice");
    check("a partida termina com alguém com 2 rodadas", over.phase === "game_over" && over.players.some((p) => p.wins === 2), over.players.map((p) => [p.id, p.wins]));
    const row = await soft(waitFor(() => stack.mock.history.length > historyBefore, 10000, "a linha do histórico"));
    check("a partida vai pro histórico com quem ganhou", row && stack.mock.history.slice(historyBefore).some((r) => String(r.room_id).startsWith("CARA:") && JSON.stringify(r).includes(over.winnerId)));
    await sleep(800);
    check("quem só assistiu não tem o botão de voltar pra sala", !(await pageHas(bruno.page, "Voltar para a sala")));
    const gameNo = over.gameNumber;
    await clickButton(alice.page, "Voltar para a sala", 15000);
    await waitPhase([carla, alice], "lobby", 15000);
    v = await view(room, "Carla");
    check("'Voltar para a sala' leva os dois pro lobby, placar zerado e mesmo host", v.phase === "lobby" && v.players.length === 2 && v.players.every((p) => p.wins === 0) && v.hostId === "Carla", { host: v.hostId, players: v.players.map((p) => [p.id, p.wins]) });
    check("as escolhas da sala continuam (chute livre)", v.guessMode === "free");
    await clickWhenReady(carla.page, "[data-cara-start]");
    await waitPhase([carla, alice], "playing", 20000);
    v = await view(room, "Alice");
    check("a segunda partida começa do zero (rodada 1, nenhuma pergunta)", v.gameNumber === gameNo + 1 && v.roundNo === 1 && v.questions.length === 0, { game: v.gameNumber, round: v.roundNo });

    // ── the robot can be removed and called again ──────────────────────────
    suite("Cara a Cara (cantos): tirar o robô e chamar de novo");
    const botRoom = rid();
    await bruno.page.goto(`${BASE}/cara/${botRoom}`, { waitUntil: "domcontentloaded" });
    await clickWhenReady(bruno.page, "[data-cara-add-bot]", 60000);
    await waitFor(async () => (await view(botRoom, "Bruno")).players.length === 2, 8000, "o robô sentar");
    await sleep(600);
    await clickWhenReady(bruno.page, '[data-cara-kick="bot:1"]');
    const botGone = await soft(waitFor(async () => (await view(botRoom, "Bruno")).players.length === 1, 8000, "o robô sair"));
    check("o host tira o robô e a vaga abre de novo", botGone && (await soft(waitSel(bruno.page, "[data-cara-add-bot]", 5000))));
    check("tirar o robô não mostra a tela de expulso pra ninguém", !(await pageHas(bruno.page, "O host removeu você")));
    await clickWhenReady(bruno.page, "[data-cara-add-bot]");
    check("e dá pra chamar o robô de novo", await soft(waitFor(async () => (await view(botRoom, "Bruno")).players.length === 2, 8000, "o robô voltar")));

    suite("Cara a Cara (cantos): sem erros na tela");
    for (const u of everyone) check(`nenhum erro de página com ${u.name}`, realErrors(u).length === 0, realErrors(u).slice(0, 3));
  } finally {
    for (const u of everyone) await u.close().catch(() => {});
  }
};

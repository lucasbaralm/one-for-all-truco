// "cara" suite: two people play Cara a Cara (Guess Who) THROUGH THE SCREEN, each in their own Chrome, and what the
// screen shows is checked against the server at every step. It covers:
//   • the lobby page creating a room with the chosen deck (?deck=anime), only the host changing deck / best of;
//   • each player's secret character and flipped cards staying with them (the other player, a spectator and the
//     raw view over the wire never see them), and both secrets revealed once the round is over;
//   • a question, its answer, flipping cards (kept across a reload), the questions log on both screens;
//   • a right guess winning the round, a wrong guess handing it to the other player, the starter alternating;
//   • the round end overlay, "ready" from both skipping the countdown, the game over and the match_history row;
//   • the decks showing their pictures from the site itself (public/cara, nothing from other hosts), and a
//     walkover claimed after the other player left;
//   • the JoJo, Hora de Aventura, Arcane and X-Men decks: a room created from the game page for each one, a board of
//     30 of its characters with their pictures and group badges, the deck picker at 5 screen sizes;
//   • a best of 1 against the test bot (it asks and answers on its own; no history row);
//   • the layout of the asking and answering screens at real usable screen sizes (PNGs in e2e/out/).
//   node e2e/run.cjs cara

const { BASE, suite, check, newUser, waitSel, sleep, shot, peek, waitFor } = require("../kit.cjs");

const VIEWPORTS = [
  { name: "1536x730", w: 1536, h: 730 },
  { name: "1366x633", w: 1366, h: 633 },
  { name: "960x945", w: 960, h: 945 },
  { name: "412x780", w: 412, h: 780 },
  { name: "360x650", w: 360, h: 650 },
];
const DESKTOP = { width: 1536, height: 730 };

const DECKS = ["pokemon", "anime", "jojo", "adventure", "arcane", "xmen"];
const rid = () => "C" + Math.random().toString(36).slice(2, 5).toUpperCase();
const view = (room, name) => peek(room, "cara", name);
const attr = (page, sel, name) => page.$eval(sel, (e, n) => e.getAttribute(n), name).catch(() => null);
// The room lobby is its own screen (no data-cara-phase): it counts as phase "lobby".
const phaseOf = async (page) => ((await page.$("[data-cara-lobby]")) ? "lobby" : attr(page, "[data-cara-phase]", "data-cara-phase"));
const card = (id) => `[data-cara-board] [data-cara-card="${id}"]`;
// Image requests that fail are handled by the card itself (initials on the series color): not a page error.
const realErrors = (u) => u.errors.filter((e) => !/Failed to load resource|favicon|WebSocket|ERR_/.test(e));

async function waitPhase(users, phase, ms = 60000) {
  for (const u of users) await waitFor(async () => (await phaseOf(u.page)) === phase, ms, `${u.name} na fase "${phase}"`);
}

async function clickWhenReady(page, sel, ms = 10000) {
  await waitFor(() => page.$eval(sel, (e) => !e.disabled).catch(() => false), ms, `${sel} habilitado`);
  await page.$eval(sel, (e) => e.scrollIntoView({ block: "center" }));
  await page.click(sel);
}

/** Asks `text` through the screen of whoever's turn it is, and answers it through the other's screen. */
async function askAndAnswer(asker, answerer, text, answer) {
  await waitSel(asker.page, "[data-cara-ask-input]", 15000);
  await asker.page.$eval("[data-cara-ask-input]", (e) => e.scrollIntoView({ block: "center" }));
  await asker.page.click("[data-cara-ask-input]", { clickCount: 3 });
  await asker.page.type("[data-cara-ask-input]", text);
  await clickWhenReady(asker.page, "[data-cara-ask-submit]");
  await clickWhenReady(answerer.page, `[data-cara-answer="${answer}"]`, 15000);
}

/** Guesses `characterId` through `user`'s screen: open the guess mode, pick the card, confirm. */
async function guessThrough(user, characterId) {
  try {
    // The previous round's reveal fades out over the board: wait until nothing covers it.
    await waitFor(async () => !(await user.page.$("[data-cara-roundend]")), 5000, "o fim da rodada sumir");
    await clickWhenReady(user.page, "[data-cara-guess-open]");
    await waitSel(user.page, "[data-cara-guessing]", 5000);
    await clickWhenReady(user.page, card(characterId));
    await clickWhenReady(user.page, "[data-cara-guess-confirm]");
  } catch (e) {
    await shot(user.page, `cara-falha-chute-${user.name}.png`).catch(() => {});
    throw e;
  }
}

/** At one size: nothing overflows sideways, the whole board fits on screen with readable cards, and each selector is reachable. */
async function layoutAt(page, vp, sels, label) {
  await page.setViewport({ width: vp.w, height: vp.h });
  await sleep(700);
  const m = await page.evaluate((sels) => {
    // The Next.js dev tools badge (bottom left) only exists in `next dev`: it is not part of the game screen.
    document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none"));
    window.scrollTo(0, 0);
    const cards = [...document.querySelectorAll("[data-cara-board] [data-cara-card]")].map((c) => c.getBoundingClientRect());
    const out = {
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      cards: cards.length,
      cardsOff: cards.filter((r) => r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1).length,
      minCard: Math.round(Math.min(...cards.map((r) => Math.min(r.width, r.height)))),
      items: {},
    };
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) {
        out.items[s] = "não existe";
        continue;
      }
      el.scrollIntoView({ block: "center", inline: "center" });
      const r = el.getBoundingClientRect();
      const onScreen = r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out.items[s] = onScreen && hit && (hit === el || el.contains(hit)) ? "ok" : `fora ou coberto ${JSON.stringify({ l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) })} hit=${hit ? hit.outerHTML.slice(0, 90) : null}`;
    }
    window.scrollTo(0, 0);
    return out;
  }, sels);
  check(`${label} @${vp.name}: nada vaza pro lado`, m.overflowX <= 1, m.overflowX);
  check(`${label} @${vp.name}: as 30 cartas cabem inteiras na tela`, m.cards === 30 && m.cardsOff === 0, { cards: m.cards, fora: m.cardsOff });
  check(`${label} @${vp.name}: cartas de pelo menos 36 px`, m.minCard >= 36, m.minCard);
  for (const [s, v] of Object.entries(m.items)) check(`${label} @${vp.name}: ${s} na tela e clicável`, v === "ok", v);
  await shot(page, `cara-${label}-${vp.name}.png`);
}

module.exports = async function cara({ browser, stack }) {
  const alice = await newUser(browser, "Alice");
  const bruno = await newUser(browser, "Bruno");
  const carla = await newUser(browser, "Carla");
  const users = { Alice: alice, Bruno: bruno };
  const both = [alice, bruno];
  // Every request the two players' pages make to a host other than this machine (the site, the room server and the
  // fake Supabase all run on localhost): the game must not depend on anything outside.
  const outside = new Set();
  for (const u of both) {
    u.page.on("request", (r) => {
      const url = r.url();
      if (/^(data|blob|about|chrome):/.test(url)) return;
      const host = new URL(url).hostname;
      if (host !== "localhost" && host !== "127.0.0.1") outside.add(host);
    });
  }
  try {
    // ── lobby page ──────────────────────────────────────────────────────────
    suite("Cara a Cara: página do jogo");
    await alice.page.goto(`${BASE}/lobby/cara`, { waitUntil: "domcontentloaded" });
    await waitSel(alice.page, '[data-cara-create="anime"]', 90000);
    const decksOnPage = await alice.page.$$eval("[data-cara-create]", (bs) => bs.map((b) => b.getAttribute("data-cara-create")));
    check("dá pra criar sala com os seis baralhos", decksOnPage.join() === DECKS.join(), decksOnPage);
    await sleep(800);
    await shot(alice.page, "cara-pagina-1536x730.png");
    await Promise.all([alice.page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }), alice.page.click('[data-cara-create="anime"]')]);
    const url = alice.page.url();
    check("'Criar sala' do anime abre /cara/CÓDIGO?deck=anime", /\/cara\/[A-Z0-9]{4,}\?deck=anime$/.test(url), url);
    const room = url.split("/cara/")[1].split("?")[0];

    // ── room lobby ──────────────────────────────────────────────────────────
    suite("Cara a Cara: sala");
    await waitSel(alice.page, "[data-cara-start]", 90000);
    await waitFor(async () => (await view(room, "Alice")).deck === "anime", 15000, "o baralho anime no servidor").catch(() => {});
    let v = await view(room, "Alice");
    check("quem criou é o host e o baralho da URL vale", v.hostId === "Alice" && v.deck === "anime", { host: v.hostId, deck: v.deck });
    check("começa com melhor de 3", v.bestOf === 3 && v.winsNeeded === 2, { bestOf: v.bestOf, winsNeeded: v.winsNeeded });
    check("sozinho não dá pra começar", await alice.page.$eval("[data-cara-start]", (b) => b.disabled));
    await bruno.page.goto(`${BASE}/cara/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(bruno.page, "[data-cara-lobby]", 90000);
    await waitFor(async () => (await view(room, "Alice")).players.length === 2, 20000, "2 pessoas na sala");
    v = await view(room, "Bruno");
    check("quem entrou depois pelo link sem ?deck não troca o baralho", v.deck === "anime", v.deck);
    const brunoCanChange = await bruno.page.$eval('[data-cara-deck="pokemon"]', (b) => !b.disabled).catch(() => false);
    const brunoCanStart = await bruno.page.$eval("[data-cara-start]", (b) => !b.disabled).catch(() => false);
    check("quem não é host não troca baralho nem começa", !brunoCanChange && !brunoCanStart, { brunoCanChange, brunoCanStart });
    await clickWhenReady(alice.page, '[data-cara-bestof="1"]');
    await waitFor(async () => (await view(room, "Bruno")).bestOf === 1, 8000, "melhor de 1").catch(() => {});
    await clickWhenReady(alice.page, '[data-cara-bestof="3"]');
    await waitFor(async () => (await view(room, "Bruno")).bestOf === 3, 8000, "melhor de 3 de novo").catch(() => {});
    check("o host troca o melhor de N e chega no outro", (await view(room, "Bruno")).bestOf === 3);
    await shot(alice.page, "cara-sala-1536x730.png");
    await clickWhenReady(alice.page, "[data-cara-start]");

    // ── round 1: question, flips, secrecy, right guess ─────────────────────
    suite("Cara a Cara: rodada 1 (pergunta, cartas baixadas, chute certo)");
    await waitPhase(both, "playing");
    const va = await view(room, "Alice");
    const vb = await view(room, "Bruno");
    check("as duas pessoas veem o mesmo tabuleiro de 30 personagens do anime", va.board.length === 30 && va.board.join() === vb.board.join() && va.board.every((id) => !/^p\d+$/.test(id)), va.board.slice(0, 4));
    check("cada um tem um personagem secreto do tabuleiro, e são diferentes", !!va.mySecret && !!vb.mySecret && va.mySecret !== vb.mySecret && va.board.includes(va.mySecret) && va.board.includes(vb.mySecret), { a: va.mySecret, b: vb.mySecret });
    check("ninguém recebe o segredo do outro (a lista de segredos só vem no fim da rodada)", va.secrets === null && vb.secrets === null);
    const secretOnScreen = { Alice: await attr(alice.page, "[data-cara-secret]", "data-cara-secret"), Bruno: await attr(bruno.page, "[data-cara-secret]", "data-cara-secret") };
    check("a tela de cada um mostra o próprio segredo", secretOnScreen.Alice === va.mySecret && secretOnScreen.Bruno === vb.mySecret, secretOnScreen);
    const boardCount = await alice.page.$$eval("[data-cara-board] [data-cara-card]", (c) => c.length);
    check("o tabuleiro na tela tem 30 cartas", boardCount === 30, boardCount);
    // Every picture is served by the site itself (public/cara): nothing is loaded from other hosts.
    const animeImgs = () => alice.page.$$eval("[data-cara-board] img", (is) => is.map((i) => ({ done: i.complete, ok: i.naturalWidth > 0, src: i.currentSrc })));
    await waitFor(async () => {
      const is = await animeImgs();
      return is.length >= 30 && is.every((i) => i.done);
    }, 30000, "as 30 fotos do anime carregarem").catch(() => {});
    const aImgs = await animeImgs();
    check("as cartas do anime mostram a foto de cada personagem, servida pelo próprio site", aImgs.length === 30 && aImgs.every((i) => i.ok && i.src.startsWith(`${BASE}/cara/anime/`)), aImgs.filter((i) => !i.ok || !i.src.startsWith(`${BASE}/cara/anime/`)).slice(0, 3));

    // a spectator
    await carla.page.goto(`${BASE}/cara/${room}`, { waitUntil: "domcontentloaded" });
    await waitFor(async () => (await phaseOf(carla.page)) === "playing", 60000, "a Carla vendo a partida");
    const vc = await view(room, "Carla");
    check("quem só assiste não recebe nenhum segredo", vc.mySecret === null && vc.secrets === null && vc.myDown.length === 0, { mySecret: vc.mySecret });
    check("a tela de quem assiste não tem segredo nem formulário de pergunta", !(await carla.page.$("[data-cara-secret]")) && !(await carla.page.$("[data-cara-ask-input]")));
    check("e a Carla não ganhou lugar na partida", (await view(room, "Alice")).players.length === 2);

    const s1 = va.turnId;
    const o1 = s1 === "Alice" ? "Bruno" : "Alice";
    check("quem começa tem a vez de perguntar", va.step === "ask" && !!users[s1]);
    await askAndAnswer(users[s1], users[o1], "É do X-Men?", "no");
    await waitFor(async () => {
      const s = await view(room, s1);
      return s.questions.length === 1 && s.questions[0].answer === "no";
    }, 10000, "a pergunta respondida no servidor");
    let q = (await view(room, s1)).questions[0];
    check("a pergunta e a resposta chegam no servidor", q.by === s1 && q.text === "É do X-Men?" && q.answer === "no", q);
    for (const u of both) {
      const n = await waitFor(async () => (await attr(u.page, "[data-cara-questions]", "data-cara-questions")) === "1", 8000, `${u.name} ver a pergunta`).catch(() => false);
      check(`${u.name} vê a pergunta no histórico`, !!n && (await u.page.evaluate(() => document.body.innerText.includes("É do X-Men?"))));
    }
    let vs = await view(room, s1);
    check("depois da resposta a vez de perguntar passa pro outro", vs.turnId === o1 && vs.step === "ask", { turn: vs.turnId, step: vs.step });

    // the starter flips three cards that are not their opponent's secret
    const opponentSecret = { [s1]: (await view(room, o1)).mySecret, [o1]: (await view(room, s1)).mySecret };
    const toFlip = va.board.filter((id) => id !== opponentSecret[s1]).slice(0, 3);
    for (const id of toFlip) await clickWhenReady(users[s1].page, card(id));
    await waitFor(async () => (await view(room, s1)).myDown.length === 3, 8000, "as 3 cartas baixadas no servidor").catch(() => {});
    vs = await view(room, s1);
    check("as cartas baixadas ficam guardadas no servidor", toFlip.every((id) => vs.myDown.includes(id)), vs.myDown);
    const downOnScreen = await users[s1].page.$$eval("[data-cara-board] [data-cara-card][data-down='true']", (c) => c.map((x) => x.getAttribute("data-cara-card")));
    check("e aparecem baixadas na tela de quem baixou", toFlip.every((id) => downOnScreen.includes(id)), downOnScreen);
    const otherSees = await users[o1].page.$$eval("[data-cara-board] [data-cara-card][data-down='true']", (c) => c.length);
    check("o outro não vê as cartas que você baixou", otherSees === 0 && (await view(room, o1)).myDown.length === 0, otherSees);
    await clickWhenReady(users[s1].page, card(toFlip[2]));
    await waitFor(async () => (await view(room, s1)).myDown.length === 2, 8000, "levantar uma carta").catch(() => {});
    check("clicar de novo levanta a carta", (await view(room, s1)).myDown.length === 2);
    await users[s1].page.reload({ waitUntil: "domcontentloaded" });
    await waitFor(async () => (await phaseOf(users[s1].page)) === "playing", 60000, "voltar depois de recarregar");
    await sleep(600);
    const afterReload = await users[s1].page.$$eval("[data-cara-board] [data-cara-card][data-down='true']", (c) => c.map((x) => x.getAttribute("data-cara-card")));
    check("recarregar a página mantém as cartas baixadas", afterReload.length === 2 && toFlip.slice(0, 2).every((id) => afterReload.includes(id)), afterReload);

    // layout: the asking screen (o1's turn) and the answering screen, at every size
    suite("Cara a Cara: layout da partida");
    await users[o1].page.type("[data-cara-ask-input]", "Usa óculos?");
    for (const vp of VIEWPORTS) await layoutAt(users[o1].page, vp, ["[data-cara-secret]", "[data-cara-ask-input]", "[data-cara-ask-submit]", "[data-cara-guess-open]", "[data-cara-aloud-asked]"], "pergunta");
    await users[o1].page.setViewport(DESKTOP);
    await clickWhenReady(users[o1].page, "[data-cara-ask-submit]");
    await waitSel(users[s1].page, '[data-cara-answer="yes"]', 10000);
    for (const vp of VIEWPORTS) await layoutAt(users[s1].page, vp, ['[data-cara-answer="yes"]', '[data-cara-answer="no"]', '[data-cara-answer="unsure"]'], "resposta");
    await users[s1].page.setViewport(DESKTOP);
    await clickWhenReady(users[s1].page, '[data-cara-answer="unsure"]');
    await waitFor(async () => (await view(room, o1)).questions[1]?.answer === "unsure", 8000, "a resposta 'não sei'").catch(() => {});
    check("'Não sei' também é uma resposta", (await view(room, o1)).questions[1]?.answer === "unsure");

    // Asking aloud (on a call or side by side): s1 asks out loud, o1 answers out loud and taps "Respondi, minha vez".
    suite("Cara a Cara: pergunta por voz");
    await waitFor(async () => (await view(room, s1)).turnId === s1, 8000, "a vez voltar pra quem começou");
    await waitSel(users[o1].page, "[data-cara-aloud-answered]", 10000);
    for (const vp of VIEWPORTS) await layoutAt(users[o1].page, vp, ["[data-cara-aloud-answered]"], "voz");
    await users[o1].page.setViewport(DESKTOP);
    await clickWhenReady(users[o1].page, "[data-cara-aloud-answered]");
    await waitFor(async () => (await view(room, s1)).turnId === o1, 8000, "a vez passar depois da resposta por voz").catch(() => {});
    vs = await view(room, s1);
    check("'Respondi, minha vez' passa a vez sem digitar nada", vs.turnId === o1 && vs.step === "ask" && vs.questions[2]?.by === s1 && vs.questions[2]?.answer === "aloud", vs.questions[2]);
    await waitFor(() => users[s1].page.evaluate(() => document.body.innerText.includes("pergunta por voz")), 8000, "a pergunta por voz no histórico").catch(() => {});
    check("a pergunta por voz aparece no histórico da rodada", await users[s1].page.evaluate(() => document.body.innerText.includes("pergunta por voz")));
    // now o1 asks aloud and taps "Perguntei por voz" on their own screen
    await clickWhenReady(users[o1].page, "[data-cara-aloud-asked]");
    await waitFor(async () => (await view(room, s1)).turnId === s1, 8000, "a vez voltar depois da pergunta por voz").catch(() => {});
    vs = await view(room, s1);
    check("'Perguntei por voz' também passa a vez", vs.turnId === s1 && vs.questions.length === 4 && vs.questions[3]?.by === o1, { turn: vs.turnId, n: vs.questions.length });

    // after the two aloud questions it's s1's turn again: s1 guesses right
    await guessThrough(users[s1], opponentSecret[s1]);
    await waitPhase(both, "round_end", 15000);
    const roundEndWinner = await attr(alice.page, "[data-cara-roundend]", "data-cara-roundend");
    check("chute certo: quem chutou leva a rodada", roundEndWinner === s1, roundEndWinner);
    vs = await view(room, o1);
    check("no fim da rodada os dois segredos são revelados pros dois", vs.secrets && vs.secrets[s1] === opponentSecret[o1] && vs.secrets[o1] === opponentSecret[s1], vs.secrets);
    check("o placar conta 1 rodada pra quem acertou", vs.players.find((p) => p.id === s1).wins === 1 && vs.players.find((p) => p.id === o1).wins === 0);
    const endText = await users[o1].page.evaluate(() => document.querySelector("[data-cara-roundend]")?.innerText || "");
    check("o fim da rodada diz quem chutou o quê", endText.includes("acertou") && endText.includes("levou a rodada"), endText.slice(0, 200));
    await shot(users[o1].page, "cara-fim-rodada-1536x730.png");
    for (const u of both) await clickWhenReady(u.page, "[data-cara-ready]", 5000).catch(() => {});

    // ── round 2: the other starts, wrong guess hands the round over ────────
    suite("Cara a Cara: rodada 2 (chute errado)");
    await waitPhase(both, "playing", 20000);
    let r2 = await view(room, "Alice");
    check("a rodada 2 começa com outro tabuleiro e quem não começou antes", r2.roundNo === 2 && r2.turnId === o1 && r2.questions.length === 0 && r2.myDown.length === 0, { round: r2.roundNo, turn: r2.turnId });
    const secret2 = { [s1]: (await view(room, s1)).mySecret, [o1]: (await view(room, o1)).mySecret };
    const wrong = r2.board.find((id) => id !== secret2[s1] && id !== secret2[o1]);
    await guessThrough(users[o1], wrong);
    await waitPhase(both, "round_end", 15000);
    const w2 = await attr(alice.page, "[data-cara-roundend]", "data-cara-roundend");
    check("chute errado: a rodada vai pro outro", w2 === s1, w2);
    for (const u of both) await clickWhenReady(u.page, "[data-cara-ready]", 5000).catch(() => {});

    // ── game over ───────────────────────────────────────────────────────────
    suite("Cara a Cara: fim da partida");
    await waitPhase(both, "game_over", 20000);
    const fv = await view(room, "Alice");
    check("2 rodadas num melhor de 3 encerram a partida", fv.winnerId === s1 && fv.players.find((p) => p.id === s1).wins === 2, { winner: fv.winnerId });
    for (const u of both) {
      const txt = await u.page.evaluate(() => document.body.innerText);
      check(`${u.name} vê o resultado do próprio ponto de vista`, u.name === s1 ? /Você venceu/i.test(txt) : /Você ficou em 2º/i.test(txt) && txt.includes(`${s1} venceu`), txt.slice(0, 160));
    }
    await shot(alice.page, "cara-fim-1536x730.png");
    await waitFor(() => stack.mock.history.some((h) => h.room_id === `CARA:${room}`), 10000, "a linha do histórico").catch(() => {});
    const row = stack.mock.history.find((h) => h.room_id === `CARA:${room}`);
    check("a partida foi pro histórico com o prefixo CARA:", !!row);
    if (row) check("o histórico tem o vencedor e as rodadas de cada um", row.winner_name === s1 && row.players_summary.some((p) => p.name === s1 && p.score === 2) && row.players_summary.some((p) => p.name === o1 && p.score === 0), row);

    // ── Pokémon deck: real artwork, then a walkover ────────────────────────
    suite("Cara a Cara: baralho Pokémon e W.O.");
    // The game over panel animates in: click through the DOM once the button exists. One click brings both back.
    await waitFor(
      () => alice.page.evaluate(() => {
        const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Voltar para a sala"));
        if (b) b.click();
        return !!b;
      }),
      8000,
      "o botão de voltar pra sala"
    );
    await waitPhase(both, "lobby", 15000);
    check("'Voltar para a sala' leva os dois de volta pra sala", true);
    await clickWhenReady(alice.page, '[data-cara-deck="pokemon"]');
    await clickWhenReady(alice.page, '[data-cara-bestof="1"]');
    await waitFor(async () => {
      const s = await view(room, "Bruno");
      return s.deck === "pokemon" && s.bestOf === 1 && s.players.length === 2;
    }, 10000, "baralho Pokémon, melhor de 1").catch(() => {});
    await clickWhenReady(alice.page, "[data-cara-start]");
    await waitPhase(both, "playing");
    const pv = await view(room, "Alice");
    check("o tabuleiro Pokémon tem 30 Pokémon diferentes", pv.board.length === 30 && new Set(pv.board).size === 30 && pv.board.every((id) => /^p\d+$/.test(id)), pv.board.slice(0, 5));
    // kit.waitFor only returns true: read the images once they are all done loading.
    const boardImgs = () => alice.page.$$eval("[data-cara-board] img", (is) => is.map((i) => ({ done: i.complete, ok: i.naturalWidth > 0, src: i.currentSrc })));
    await waitFor(async () => {
      const is = await boardImgs();
      return is.length >= 30 && is.every((i) => i.done);
    }, 30000, "as 30 artes carregarem").catch(() => {});
    const imgs = await boardImgs();
    check("as cartas mostram a arte oficial de cada Pokémon, servida pelo próprio site", imgs.length === 30 && imgs.every((i) => i.ok && i.src.startsWith(`${BASE}/cara/pokemon/`)), imgs.filter((i) => !i.ok || !i.src.startsWith(`${BASE}/cara/pokemon/`)).slice(0, 3));
    await shot(alice.page, "cara-pokemon-1536x730.png");

    await bruno.close(); // Bruno's whole Chrome goes away (the socket closes for sure)
    await waitSel(alice.page, "[data-cara-away]", 15000);
    check("quando o outro sai, aparece o aviso de ausência", true);
    await waitSel(alice.page, "[data-cara-claim]", 30000);
    await clickWhenReady(alice.page, "[data-cara-claim]");
    await waitPhase([alice], "game_over", 15000);
    const wo = await view(room, "Alice");
    check("o W.O. encerra a partida com vitória de quem ficou", wo.winnerId === "Alice" && wo.walkover === true, { winner: wo.winnerId, walkover: wo.walkover });
    check("a tela diz que foi por W.O.", await alice.page.evaluate(() => /W\.O\./.test(document.body.innerText)));

    // ── The decks of one series: a room from the game page, against the robot ──
    suite("Cara a Cara: baralhos JoJo, Hora de Aventura, Arcane e X-Men");
    for (const deck of ["jojo", "adventure", "arcane", "xmen"]) {
      await alice.page.goto(`${BASE}/lobby/cara`, { waitUntil: "domcontentloaded" });
      await waitSel(alice.page, `[data-cara-create="${deck}"]`, 60000);
      await Promise.all([alice.page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }), alice.page.click(`[data-cara-create="${deck}"]`)]);
      const deckRoom = alice.page.url().split("/cara/")[1].split("?")[0];
      await clickWhenReady(alice.page, "[data-cara-add-bot]", 30000);
      await waitFor(async () => {
        const v = await view(deckRoom, "Alice");
        return v.deck === deck && v.players.length === 2;
      }, 15000, `sala ${deck} com o robô`).catch(() => {});
      const picked = await alice.page.$eval(`[data-cara-deck="${deck}"]`, (b) => b.getAttribute("aria-pressed")).catch(() => null);
      check(`${deck}: a sala abre com o baralho escolhido marcado`, (await view(deckRoom, "Alice")).deck === deck && picked === "true", picked);
      await clickWhenReady(alice.page, "[data-cara-start]");
      await waitPhase([alice], "playing");
      const dv = await view(deckRoom, "Alice");
      const prefix = { jojo: "jj-", adventure: "at-", arcane: "ar-", xmen: "xm-" }[deck];
      check(`${deck}: 30 personagens diferentes, todos do baralho`, dv.board.length === 30 && new Set(dv.board).size === 30 && dv.board.every((id) => id.startsWith(prefix)), dv.board.slice(0, 4));
      const deckImgs = () => alice.page.$$eval("[data-cara-board] img", (is) => is.map((i) => ({ done: i.complete, ok: i.naturalWidth > 0, src: i.currentSrc })));
      await waitFor(async () => {
        const is = await deckImgs();
        return is.length >= 30 && is.every((i) => i.done);
      }, 30000, `as 30 fotos de ${deck} carregarem`).catch(() => {});
      const di = await deckImgs();
      check(`${deck}: cada carta mostra a foto do personagem, servida pelo próprio site`, di.length === 30 && di.every((i) => i.ok && i.src.startsWith(`${BASE}/cara/${deck}/`)), di.filter((i) => !i.ok || !i.src.startsWith(`${BASE}/cara/${deck}/`)).slice(0, 3));
      const badges = await alice.page.$$eval("[data-cara-board] .cara-series", (bs) => bs.length);
      check(`${deck}: as cartas mostram o selo do grupo (parte, cidade, lado)`, badges === 30, badges);
      await sleep(500);
      await shot(alice.page, `cara-${deck}-1536x730.png`);
    }

    // The deck picker of the room lobby and the game page at every size: six decks, nothing past the right edge.
    {
      const pickRoom = rid();
      await alice.page.goto(`${BASE}/cara/${pickRoom}`, { waitUntil: "domcontentloaded" });
      await waitSel(alice.page, '[data-cara-deck="xmen"]', 60000);
      for (const vp of VIEWPORTS) {
        await alice.page.setViewport({ width: vp.w, height: vp.h });
        await sleep(350);
        const fit = await alice.page.evaluate(() => {
          const tiles = [...document.querySelectorAll("[data-cara-deck]")].map((b) => b.getBoundingClientRect());
          return { tiles: tiles.length, inside: tiles.every((r) => r.left >= 0 && r.right <= window.innerWidth + 0.5), noScrollX: document.documentElement.scrollWidth <= window.innerWidth };
        });
        check(`escolha de baralho da sala em ${vp.name}: 6 opções, nada vazando pro lado`, fit.tiles === 6 && fit.inside && fit.noScrollX, fit);
        if (vp.name === "1536x730" || vp.name === "360x650") await shot(alice.page, `cara-sala-baralhos-${vp.name}.png`);
      }
      await alice.page.goto(`${BASE}/lobby/cara`, { waitUntil: "domcontentloaded" });
      await waitSel(alice.page, '[data-cara-create="xmen"]', 60000);
      for (const vp of VIEWPORTS) {
        await alice.page.setViewport({ width: vp.w, height: vp.h });
        await sleep(350);
        const fit = await alice.page.evaluate(() => {
          const tiles = [...document.querySelectorAll("[data-cara-create]")].map((b) => b.getBoundingClientRect());
          return { tiles: tiles.length, inside: tiles.every((r) => r.left >= 0 && r.right <= window.innerWidth + 0.5), noScrollX: document.documentElement.scrollWidth <= window.innerWidth };
        });
        check(`página do jogo em ${vp.name}: 6 baralhos, nada vazando pro lado`, fit.tiles === 6 && fit.inside && fit.noScrollX, fit);
        if (vp.name === "360x650") await shot(alice.page, `cara-pagina-${vp.name}.png`);
      }
      await alice.page.setViewport(DESKTOP);
    }

    // ── Test bot: Alice alone in a new room plays a best of 1 against it ──────
    suite("Cara a Cara: robô de teste");
    const botRoom = rid();
    await alice.page.goto(`${BASE}/cara/${botRoom}`, { waitUntil: "domcontentloaded" });
    await clickWhenReady(alice.page, "[data-cara-add-bot]", 30000);
    await waitFor(async () => (await view(botRoom, "Alice")).players.length === 2, 10000, "o robô sentar").catch(() => {});
    let bv = await view(botRoom, "Alice");
    check("o host chama o robô pra vaga livre", bv.players.length === 2 && bv.players[1].bot === true && bv.players[1].name === "Robô (teste)", bv.players);
    const buttonGone = await waitFor(async () => !(await alice.page.$("[data-cara-add-bot]")), 8000, "o botão do robô sumir").catch(() => false);
    check("com o robô a sala fica cheia e o botão some", !!buttonGone);
    await sleep(700); // the new row slides in
    // Free guess mode: a miss only passes the turn, so Alice keeps guessing until someone gets it right.
    await clickWhenReady(alice.page, '[data-cara-bestof="1"]');
    await clickWhenReady(alice.page, '[data-cara-guessmode="free"]');
    await clickWhenReady(alice.page, '[data-cara-yesagain="true"]');
    await waitFor(async () => {
      const v = await view(botRoom, "Alice");
      return v.bestOf === 1 && v.guessMode === "free" && v.yesAgain === true;
    }, 8000, "melhor de 1, chute livre e Sim repete a vez").catch(() => {});
    const settings = await view(botRoom, "Alice");
    check("o host escolhe o chute livre na sala", settings.guessMode === "free");
    check("o host liga 'Depois de um Sim: pergunta de novo' na sala", settings.yesAgain === true);
    await sleep(400); // the buttons' color fade
    await shot(alice.page, "cara-robo-sala.png");
    await alice.page.setViewport({ width: 412, height: 780 });
    await sleep(400);
    check("na sala do celular a escolha do chute cabe sem vazar pro lado", await alice.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await shot(alice.page, "cara-sala-412x780.png");
    await alice.page.setViewport(DESKTOP);
    await clickWhenReady(alice.page, "[data-cara-start]");
    await waitPhase([alice], "playing");
    check("o cabeçalho da partida diz que é chute livre e que o Sim repete a vez", await alice.page.evaluate(() => document.body.innerText.includes("chute livre, Sim repete a vez")));
    // Whoever starts: Alice asks once, answers what the robot asks, then guesses on each of her turns.
    let aliceAsked = false;
    let robotAsked = false;
    let noAloud = true;
    let firstMiss = null; // what the first guess did: "miss" (turn passed) or "right"
    let yesIndex = -1; // the robot's question Alice answered Sim (it keeps the turn)
    const until = Date.now() + 150000;
    while (Date.now() < until) {
      bv = await view(botRoom, "Alice");
      if (bv.phase !== "playing") break;
      const seq = bv.eventSeq;
      if (bv.turnId === "Alice" && bv.step === "answer") {
        // the first answer is Sim (the robot keeps the turn), the others Não so the round moves on
        const first = yesIndex < 0;
        if (first) yesIndex = bv.questions.length - 1;
        await clickWhenReady(alice.page, `[data-cara-answer="${first ? "yes" : "no"}"]`, 15000);
        robotAsked = true;
      } else if (bv.turnId === "Alice" && bv.step === "ask" && aliceAsked && !robotAsked) {
        // the robot said Sim to Alice's question: the turn stayed with her, she asks again
        await waitSel(alice.page, "[data-cara-ask-input]", 15000);
        await alice.page.type("[data-cara-ask-input]", "É azul?");
        await clickWhenReady(alice.page, "[data-cara-ask-submit]");
      } else if (bv.turnId === "Alice" && !aliceAsked) {
        await waitSel(alice.page, "[data-cara-ask-input]", 15000);
        noAloud = noAloud && !(await alice.page.$("[data-cara-aloud-asked]"));
        await alice.page.type("[data-cara-ask-input]", "É de JoJo?");
        await clickWhenReady(alice.page, "[data-cara-ask-submit]");
        aliceAsked = true;
      } else if (bv.turnId === "Alice" && robotAsked) {
        const pick = bv.board.find((id) => id !== bv.mySecret && !bv.myDown.includes(id));
        await guessThrough(alice, pick);
        await waitFor(async () => (await view(botRoom, "Alice")).eventSeq !== seq, 15000, "o chute chegar no servidor").catch(() => {});
        if (firstMiss === null) {
          const after = await view(botRoom, "Alice");
          const last = after.questions[after.questions.length - 1];
          if (after.phase === "playing") {
            firstMiss = "miss";
            check("chute livre: errar passa a vez pro robô", after.turnId === "bot:1" && after.step === "ask", { turn: after.turnId });
            check("chute livre: o erro fica no histórico da rodada", last?.by === "Alice" && last.answer === "miss" && last.characterId === pick, last);
            check("chute livre: o personagem chutado é virado no tabuleiro de quem chutou", after.myDown.includes(pick), after.myDown);
            await sleep(500);
            check("a tela mostra o chute errado no histórico", await alice.page.evaluate(() => /errou/i.test(document.body.innerText)));
            await shot(alice.page, "cara-chute-livre-1536x730.png");
          } else firstMiss = "right"; // 1 in 29: the first guess was right
        }
        continue;
      } else {
        // the robot's turn: wait for its move (no "out loud" button against it)
        noAloud = noAloud && !(await alice.page.$("[data-cara-aloud-answered]"));
        await sleep(250);
        continue;
      }
      await waitFor(async () => (await view(botRoom, "Alice")).eventSeq !== seq, 15000, "o lance chegar no servidor").catch(() => {});
    }
    check("Alice chegou a chutar", firstMiss !== null);
    {
      const v = await view(botRoom, "Alice");
      const next = v.questions[yesIndex + 1];
      check("depois do Sim da Alice, o robô continuou com a vez", yesIndex >= 0 && (!next || next.by === "bot:1"), { yesIndex, next });
    }
    bv = await view(botRoom, "Alice");
    const aliceQ = bv.questions.find((q) => q.by === "Alice");
    check("o robô responde a pergunta (Sim, Não ou Não sei)", !!aliceQ && ["yes", "no", "unsure"].includes(aliceQ.answer), aliceQ);
    check("o robô faz pergunta também", bv.questions.some((q) => q.by === "bot:1" && q.text.length > 0), bv.questions);
    check("contra o robô não aparecem os botões de pergunta por voz", noAloud);
    await waitPhase([alice], "game_over", 30000);
    check("a partida contra o robô chega ao fim", (await view(botRoom, "Alice")).phase === "game_over");
    await sleep(1500);
    check("partida contra o robô não vai pro histórico", !stack.mock.history.some((h) => h.room_id === `CARA:${botRoom}`));

    check("a partida inteira não fez nenhuma chamada pra fora (nem imagens)", outside.size === 0, [...outside]);
    for (const u of [alice, bruno, carla]) check(`${u.name}: nenhum erro no console`, realErrors(u).length === 0, realErrors(u).slice(0, 3));
  } finally {
    for (const u of [alice, bruno, carla]) await u.close();
  }
};

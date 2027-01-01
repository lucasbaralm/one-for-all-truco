// "damas" suite: Damas matches THROUGH THE SCREEN, each person in their own Chrome, compared with the server. It covers:
//   • the page of the game and a match against the bot, played for many moves by touching the squares;
//   • two people following a scripted opening: a move by touch and one by dragging, a forced capture (the pieces that must
//     play are marked, any other one is refused), a capture of 4 step by step with two ways to go;
//   • the board turned for whoever plays black, the rival's move replayed, the captured counts;
//   • somebody watching (no moves), a reload in the middle, resigning, the history row, the rematch with swapped colors,
//     the walkover once the other one is gone;
//   • the real screen sizes: nothing overflows and every square can be touched.
//   node e2e/run.cjs damas

const path = require("path");
const { BASE, suite, check, newUser, waitSel, clickSel, sleep, shot, peek, waitFor } = require("../kit.cjs");

const VIEWPORTS = [[1536, 730], [1366, 633], [960, 945], [412, 780], [360, 650]];
const DESKTOP = { width: 1536, height: 730 };
const code = () => "D" + Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
const view = (room, name = "Olheiro") => peek(room, "damas", name);
const soft = (p) => p.then(() => true, () => false);
const nameOf = (sq) => "abcdefgh"[sq % 8] + (8 - Math.floor(sq / 8));

// From the start, white first: black must capture on move 6 (f6 over e5) and white takes 4 on move 11, going round either way.
const OPENING = ["g3 f4", "d6 c5", "c3 d4", "c7 d6", "d4 e5", "f6 d4", "h2 g3", "e7 f6", "d2 c3", "c5 b4", "c3 a5 c7 e5 c3"].map((m) => m.split(" "));

const phase = (page) => page.$eval("[data-kit-game]", (e) => e.getAttribute("data-phase")).catch(() => null);
const status = (page) => page.$eval("[data-kit-status]", (e) => e.textContent).catch(() => "");
const body = (page) => page.evaluate(() => document.body.textContent);
const moveNo = (page) => page.$eval("[data-damas-move]", (e) => Number(e.getAttribute("data-damas-move"))).catch(() => -1);
/** The pieces on the screen: { c3: 1, ... } (without the ones on their way out). */
const pieces = (page) =>
  page.$$eval("[data-piece]:not([data-taken])", (els) => Object.fromEntries(els.map((e) => ["abcdefgh"[e.dataset.at % 8] + (8 - Math.floor(e.dataset.at / 8)), Number(e.dataset.piece)])));
const boardOf = (v) => Object.fromEntries(v.board.flatMap((p, sq) => (p ? [[nameOf(sq), p]] : [])));
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const steps = (page) => page.$$eval("[data-square][data-step]", (els) => els.map((e) => e.dataset.square).sort());
const press = (page, text) =>
  page.evaluate((t) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes(t) && !x.disabled);
    b?.click();
    return !!b;
  }, text);

const touch = (page, sq) => page.click(`[data-square="${sq}"]`);
const middle = (page, sq) =>
  page.$eval(`[data-square="${sq}"]`, (e) => {
    const r = e.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
async function dragTo(page, from, to) {
  const [a, b] = [await middle(page, from), await middle(page, to)];
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(...b, { steps: 4 });
  await page.mouse.up();
}
/** The board stopped, at move `n`, with my pieces free to play (or the match over). */
const ready = (page, n, ms = 12000) =>
  waitFor(() => page.evaluate((k) => {
    const t = document.querySelector("[data-damas-move]");
    return !!t && Number(t.dataset.damasMove) >= k && !document.querySelector("[data-damas-board][data-busy]");
  }, n), ms, `o lance ${n} na tela`);

const hideBadge = (page) => page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none")));

async function layoutAt(page, [w, h], file) {
  await page.setViewport({ width: w, height: h });
  await sleep(700);
  await hideBadge(page);
  await shot(page, `damas-${file}-${w}x${h}.png`);
  return page.evaluate(() => {
    const bad = [];
    const [W, H] = [innerWidth, innerHeight];
    if (document.documentElement.scrollWidth > W) bad.push(`rola pro lado: ${document.documentElement.scrollWidth}`);
    if (document.documentElement.scrollHeight > H) bad.push(`rola pra baixo: ${document.documentElement.scrollHeight}`);
    const inside = (e, what) => {
      const r = e.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) bad.push(`${what} fora da tela`);
      return r;
    };
    const board = inside(document.querySelector("[data-damas-board]"), "tabuleiro");
    if (Math.abs(board.width - board.height) > 1) bad.push(`tabuleiro torto: ${board.width} x ${board.height}`);
    const squares = [...document.querySelectorAll("[data-square]")];
    for (const e of squares) {
      const r = inside(e, `casa ${e.dataset.square}`);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit !== e) bad.push(`casa ${e.dataset.square} coberta por ${hit?.className}`);
    }
    const strips = [...document.querySelectorAll("[data-damas-player]")];
    for (const p of strips) {
      const r = inside(p, `jogador ${p.dataset.damasPlayer}`);
      if (r.right > board.left + 1 && r.left < board.right - 1 && r.bottom > board.top + 1 && r.top < board.bottom - 1) bad.push(`jogador ${p.dataset.damasPlayer} em cima do tabuleiro`);
      if (p.scrollWidth > p.clientWidth + 1) bad.push(`jogador ${p.dataset.damasPlayer} cortado`);
    }
    return { bad: bad.slice(0, 6), squares: squares.length, players: strips.length, board: Math.round(board.width) };
  });
}

async function againstBot({ stack, ana }) {
  suite("Damas: página do jogo e partida contra o bot");
  await ana.page.goto(`${BASE}/lobby`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await waitSel(ana.page, 'a[href="/lobby/damas"]', 60000);
  const card = await ana.page.$('a[href="/lobby/damas"]');
  await card.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await sleep(2200);
  await card.screenshot({ path: path.join(__dirname, "..", "out", "damas-menu.png") });
  await ana.page.goto(`${BASE}/lobby/damas`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await waitSel(ana.page, "[data-kit-playbots]", 60000);
  await sleep(1000);
  await hideBadge(ana.page);
  await shot(ana.page, "damas-pagina-1536x730.png", { fullPage: true });
  await press(ana.page, "Fácil");
  await clickSel(ana.page, "[data-kit-playbots]");
  await waitSel(ana.page, "[data-damas-board]", 90000);
  const room = new URL(ana.page.url()).pathname.split("/").pop();
  let v = await view(room, ana.name);
  check("a partida contra o bot começa sozinha", v.phase === "playing" && v.players.length === 2 && v.players[1].bot === "easy", v.players);
  const mine = v.mySide;
  const bottom = await ana.page.$eval(`[data-square="${mine === "white" ? "a1" : "h8"}"]`, (e) => e.getBoundingClientRect().top > innerHeight / 2);
  check("as minhas peças ficam embaixo", bottom, mine);

  let plays = 0;
  let wrong = 0;
  let crowned = false;
  while (plays < 30) {
    await waitFor(async () => {
      v = await view(room, ana.name);
      return v.phase === "game_over" || v.moves.length > 0;
    }, 20000, "a minha vez");
    if (v.phase === "game_over") break;
    await ready(ana.page, v.moveNo);
    if (!same(await pieces(ana.page), boardOf(v))) wrong++;
    if (!crowned && v.board.some((p) => p === 2 || p === 4)) {
      crowned = true;
      await sleep(300);
      await shot(ana.page, "damas-dama.png");
    }
    const m = v.moves[Math.floor(Math.random() * v.moves.length)];
    for (const sq of [m.from, ...m.path]) await touch(ana.page, nameOf(sq));
    const next = v.moveNo + 1;
    await waitFor(async () => (await view(room, ana.name)).moveNo >= next, 6000, `o meu lance ${nameOf(m.from)} ${m.path.map(nameOf).join(" ")}`);
    if (++plays === 6) await shot(ana.page, "damas-solo.png");
  }
  check(`${plays} lances meus pela tela, cada um aceito de primeira`, plays >= 8, plays);
  check("a tela mostra sempre o tabuleiro do servidor", wrong === 0, wrong);
  if (v.phase !== "game_over") {
    await clickSel(ana.page, "[data-damas-resign]");
    await clickSel(ana.page, "[data-damas-resign-yes]");
  }
  await waitFor(async () => (await body(ana.page)).includes("Jogar de novo"), 8000, "painel do fim");
  await sleep(1800);
  await shot(ana.page, "damas-fim-bot.png");
  const row = () => stack.mock.history.find((h) => h.room_id === `DAMAS:${room}`);
  check("foi para o histórico", await soft(waitFor(row, 6000, "linha do histórico")), row());
  await press(ana.page, "Jogar de novo");
  check("Jogar de novo começa outra na hora, com as cores trocadas", await soft(waitFor(async () => {
    const n = await view(room, ana.name);
    return n.phase === "playing" && n.gameNumber === 2 && n.mySide !== mine;
  }, 8000, "segunda partida")));
}

async function twoPeople({ stack, bia, caio, zeca }) {
  suite("Damas: duas pessoas");
  const room = code();
  await bia.page.goto(`${BASE}/damas/${room}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await waitSel(bia.page, "[data-kit-start]", 90000);
  await caio.page.goto(`${BASE}/damas/${room}`, { waitUntil: "domcontentloaded" });
  await waitSel(bia.page, `[data-seat="${caio.name}"]`, 60000);
  await sleep(300);
  await shot(bia.page, "damas-sala-1536x730.png");
  await clickSel(bia.page, "[data-kit-start]");
  await Promise.all([bia, caio].map((u) => waitSel(u.page, "[data-damas-board]")));
  await zeca.page.goto(`${BASE}/damas/${room}`, { waitUntil: "domcontentloaded" });
  await waitSel(zeca.page, "[data-damas-board]", 60000);
  let v = await view(room);
  const [white, black] = v.whiteId === bia.name ? [bia, caio] : [caio, bia];
  const all = [white, black, zeca];
  check("quem joga com as escuras vê o tabuleiro virado, os outros não", !!(await black.page.$("[data-damas-board][data-flip]")) && !(await white.page.$("[data-flip]")) && !(await zeca.page.$("[data-flip]")));
  check("quem chega depois só assiste", !!(await zeca.page.$("[data-kit-watching]")) && !(await zeca.page.$("[data-square][data-can]")) && !(await zeca.page.$("[data-damas-resign]")));
  await touch(black.page, "b6");
  await touch(black.page, "a5");
  check("fora da vez nada anda", (await view(room)).moveNo === 0 && (await steps(black.page)).length === 0);

  // Touching a piece shows where it goes; another one changes the choice; the same one gives it back.
  await touch(white.page, "g3");
  check("tocar na peça mostra as casas", (await steps(white.page)).join() === "f4,h4", await steps(white.page));
  await touch(white.page, "c3");
  check("tocar em outra troca a escolha", (await steps(white.page)).join() === "b4,d4", await steps(white.page));
  await touch(white.page, "c3");
  check("tocar de novo larga a peça", (await steps(white.page)).length === 0);

  const everyone = async (n) => {
    await Promise.all(all.map((u) => ready(u.page, n)));
    v = await view(room);
    const boards = await Promise.all(all.map((u) => pieces(u.page)));
    return boards.every((b) => same(b, boardOf(v)));
  };
  let equal = 0;
  for (let i = 0; i < 10; i++) {
    const u = i % 2 === 0 ? white : black;
    const [from, to] = OPENING[i];
    await ready(u.page, i);
    if (i === 5) {
      const marked = await u.page.$$eval(".damas-must", (els) => els.length);
      check("captura obrigatória: a peça que tem que jogar fica marcada", marked === 1 && /captura obrigatória/.test(await status(u.page)), [marked, await status(u.page)]);
      await sleep(250);
      await shot(u.page, "damas-obrigatoria.png");
      await touch(u.page, "b6");
      check("e outra peça é recusada, com o motivo", await soft(waitFor(async () => /Captura obrigatória/.test(await status(u.page)), 3000, "aviso")) && (await steps(u.page)).length === 0);
    }
    if (i === 1 || i === 2) await dragTo(u.page, from, to);
    else {
      await touch(u.page, from);
      await touch(u.page, to);
    }
    if (await everyone(i + 1)) equal++;
  }
  check("10 lances (toque e arrasto) iguais nas três telas e no servidor", equal === 10, equal);
  check("arrastar para uma casa errada devolve a peça, que continua escolhida", await (async () => {
    await dragTo(white.page, "c3", "c5");
    await sleep(300);
    return (await view(room)).moveNo === 10 && (await pieces(white.page)).c3 === 1 && (await steps(white.page)).length === 2;
  })());

  suite("Damas: captura de 4 com dois caminhos");
  await waitFor(async () => /capture 4 peças/.test(await status(white.page)), 5000, "status da captura");
  const first = await steps(white.page);
  check("os dois caminhos aparecem para escolher", first.join() === "a5,e5", first);
  await touch(white.page, "a5");
  await sleep(250);
  check("no meio da captura só a próxima casa acende, e a peça pulada some aos poucos", (await steps(white.page)).join() === "c7" && (await white.page.$$("[data-taken]")).length === 1, await steps(white.page));
  await shot(white.page, "damas-captura.png");
  check("nada foi enviado antes do fim", (await view(room)).moveNo === 10);
  await touch(white.page, "c7");
  await touch(white.page, "e5");
  await touch(white.page, "c3");
  check("a captura inteira vale nas três telas", await everyone(11), v.left);
  check("4 capturadas de um lado, 1 do outro", v.left.white === 11 && v.left.black === 8, v.left);
  const taken = (u, id) => u.page.$eval(`[data-damas-player="${id}"] [data-damas-taken]`, (e) => Number(e.dataset.damasTaken));
  check("e a contagem aparece para todos", (await Promise.all(all.map((u) => taken(u, white.name)))).join() === "4,4,4" && (await taken(white, black.name)) === 1);
  await sleep(300);
  await shot(black.page, "damas-virado.png");

  suite("Damas: cada tela");
  for (const size of VIEWPORTS) {
    const r = await layoutAt(black.page, size, "mesa");
    check(`${size.join("x")}: tabuleiro de ${r.board}px inteiro na tela, casas clicáveis`, r.bad.length === 0 && r.squares === 32 && r.players === 2, r);
  }
  await layoutAt(zeca.page, [412, 780], "assistindo").then((r) => check("assistindo no celular também cabe", r.bad.length === 0, r));
  await Promise.all([black, zeca].map((u) => u.page.setViewport(DESKTOP)));

  suite("Damas: recarregar, desistir e revanche");
  await black.page.reload({ waitUntil: "domcontentloaded" });
  await waitSel(black.page, "[data-damas-board]", 30000);
  await ready(black.page, 11);
  check("recarregar volta para o mesmo tabuleiro e a mesma vez", same(await pieces(black.page), boardOf(v)) && await soft(waitSel(black.page, "[data-square][data-can]", 5000)));
  await touch(black.page, await black.page.$eval("[data-square][data-can]", (e) => e.dataset.square));
  await touch(black.page, (await steps(black.page))[0]);
  check("e dá pra continuar jogando", await soft(waitFor(async () => (await view(room)).moveNo === 12, 5000, "o lance depois de recarregar")));

  await clickSel(white.page, "[data-damas-resign]");
  await waitSel(white.page, "[data-damas-resign-yes]");
  await sleep(300);
  await shot(white.page, "damas-desistir.png");
  await press(white.page, "Continuar");
  check("desistir pede confirmação", (await view(room)).phase === "playing");
  await waitFor(async () => !(await white.page.$("[data-damas-resign-yes]")), 3000, "o aviso fechar");
  await clickSel(white.page, "[data-damas-resign]");
  await clickSel(white.page, "[data-damas-resign-yes]");
  await Promise.all(all.map((u) => waitFor(async () => (await body(u.page)).includes("por desistência"), 8000, "painel do fim")));
  await sleep(1800);
  await shot(black.page, "damas-fim.png");
  check("cada um lê o seu resultado", (await body(black.page)).includes("Você venceu!") && (await body(white.page)).includes(`${black.name} venceu`) && (await body(zeca.page)).includes(`${black.name} venceu`));
  const row = () => stack.mock.history.find((h) => h.room_id === `DAMAS:${room}`);
  check("a vitória foi para o histórico", (await soft(waitFor(row, 6000, "linha do histórico"))) && row().winner_name === black.name && row().players_summary.length === 2, row());
  await press(black.page, "Voltar para a sala");
  await waitSel(bia.page, "[data-kit-start]", 10000);
  await sleep(300);
  await clickSel(bia.page, "[data-kit-start]");
  await waitFor(async () => (v = await view(room)).phase === "playing", 8000, "a revanche");
  check("na revanche as cores trocam, com o placar da sala", v.whiteId === black.name && v.players.find((p) => p.id === black.name).wins === 1, [v.whiteId, v.players.map((p) => p.wins)]);
  await waitFor(async () => (await phase(white.page)) === "playing" && !!(await white.page.$("[data-flip]")), 5000, "o tabuleiro virar");
  check("e o tabuleiro vira para quem agora joga com as escuras", !(await black.page.$("[data-flip]")) && (await moveNo(white.page)) === 0);

  suite("Damas: a outra pessoa saiu");
  await white.page.goto("about:blank");
  check("a tela mostra quem saiu e quanto falta", await soft(waitSel(black.page, "[data-damas-away]", 8000)));
  await sleep(300);
  await shot(black.page, "damas-saiu.png");
  check("ainda não dá para pedir a vitória", !(await black.page.$("[data-damas-claim]")));
  check("depois do tempo aparece o botão", await soft(waitSel(black.page, "[data-damas-claim]", 30000)));
  // The page estimates the server clock, so on a loaded machine the button may come a little early: the server refuses, one presses again.
  let refused = -1;
  const won = await soft(waitFor(async () => {
    if ((v = await view(room)).phase === "game_over") return true;
    refused++;
    await black.page.click("[data-damas-claim]").catch(() => {});
    await sleep(600);
    return (v = await view(room)).phase === "game_over";
  }, 25000, "a vitória por abandono"));
  check(`e a vitória por abandono vale (${Math.max(0, refused)} recusas antes da hora)`, won && v.reason === "away" && v.winnerId === black.name, [v.phase, v.reason, await status(black.page)]);
}

module.exports = async function damasSuite({ browser, stack }) {
  const [ana, bia, caio, zeca] = await Promise.all(["Ana Dama", "Bia Dama", "Caio Dama", "Zeca Dama"].map((n) => newUser(browser, n, { viewport: DESKTOP })));
  const all = [ana, bia, caio, zeca];
  try {
    await againstBot({ stack, ana });
    await twoPeople({ stack, bia, caio, zeca });
    for (const u of all) {
      const errors = u.errors.filter((e) => !/WebSocket|favicon|404|Failed to load resource/.test(e));
      check(`${u.name}: nenhum erro no console`, errors.length === 0, errors.slice(0, 3));
    }
  } finally {
    await Promise.all(all.map((u) => u.close()));
  }
};

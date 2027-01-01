// "rooms" suite: changing the game of a room (the host takes everybody along) and the live room list of the menu.
// Four people, each in their own Chrome, through the screen, checked against the server:
//   • the list on the menu: empty, open rooms (Entrar), matches that started (Assistir), my own room (Voltar), rooms
//     that empty out leaving the list; no secret and no answer without a login;
//   • the host changes the game in the lobby, mid match and from the end panel; nobody else sees the button; whoever
//     watches goes along; the seats, the host and the room code are kept; the browser's Back does not reopen the old room;
//   • a game with fewer seats: the rest watches and takes the seat that frees up; a code already in use in the other game;
//   • somebody reloading at the very moment of the change, and somebody opening an old link, end up in the right room;
//   • Fodinha's waiting room (on the room server): seats, order, start, coming and going from it;
//   • every lobby and match header with the new button, the picker and the list at the usual window sizes.
//   node e2e/run.cjs rooms

const { BASE, PORTS, GATE_COOKIE_VALUE, suite, check, newUser, rawPlayer, waitSel, sleep, shot, waitFor } = require("../kit.cjs");

const SIZES = [
  { width: 1536, height: 730 },
  { width: 1366, height: 633 },
  { width: 960, height: 945 },
  { width: 412, height: 780 },
  { width: 360, height: 650 },
];
const ROUTE = { fodinha: "game" };
const PARTY = { fodinha: "main" };
const path = (game, room) => `/${ROUTE[game] || game}/${room}`;
const at = (page) => new URL(page.url()).pathname;
const code = () => "R" + Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 4).toUpperCase().padEnd(4, "X");
const soft = (p) => p.then(() => true).catch(() => false);
const realErrors = (u) => u.errors.filter((e) => !/Failed to load resource|favicon|WebSocket|ERR_/.test(e));

const rooms = async (token = "user:Olheiro") => {
  const res = await fetch(`http://localhost:${PORTS.party}/rooms`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.status, rooms: res.ok ? (await res.json()).rooms : [] };
};
const entryOf = async (game, room) => (await rooms()).rooms.find((r) => r.game === game && r.room === room);
/** Waits until the directory shows exactly these people (in seat order), all connected. */
const seated = (game, room, names, ms = 20000) =>
  soft(waitFor(async () => {
    const e = await entryOf(game, room);
    return !!e && e.players.map((p) => p.name).join() === names.join() && e.players.every((p) => p.connected);
  }, ms, `${names} em ${game}/${room}`));

const everybodyAt = (users, target, ms = 30000) =>
  soft(waitFor(() => users.every((u) => at(u.page) === target), ms, `todos em ${target}`));

async function clickText(page, label, ms = 15000) {
  const find = (l, click) => {
    const b = [...document.querySelectorAll("button")].find((x) => !x.disabled && ((x.textContent || "").trim().includes(l) || x.getAttribute("aria-label") === l));
    if (b && click) b.click();
    return !!b;
  };
  await waitFor(() => page.evaluate(find, label, false), ms, `o botão "${label}"`);
  await page.evaluate(find, label, true);
}

/** A real mouse click: fails when the button is covered or off screen. */
async function press(page, sel, ms = 15000) {
  await page.waitForSelector(sel, { visible: true, timeout: ms });
  await page.$eval(sel, (e) => e.scrollIntoView({ block: "center" }));
  await sleep(250);
  await page.click(sel);
}

/** The host opens the picker, chooses the game and confirms. */
async function changeTo(page, game, variant) {
  await press(page, variant ? `[data-change-game="${variant}"]` : "[data-change-game]");
  await press(page, `[data-change-to="${game}"]`);
  await press(page, "[data-change-confirm]");
}

/** What is wrong with the layout: sideways overflow, or `sel` not on screen / not clickable at its center. */
const layoutProblems = (page, sel) =>
  page.evaluate((s) => {
    const problems = [];
    const extra = document.documentElement.scrollWidth - window.innerWidth;
    if (extra > 1) problems.push(`transborda ${extra}px pro lado`);
    const el = s && document.querySelector(s);
    if (s && !el) return [...problems, `${s} não existe`];
    if (el) {
      const r = el.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const top = document.elementFromPoint(x, y);
      if (r.left < -1 || r.right > window.innerWidth + 1 || r.top < -1 || r.bottom > window.innerHeight + 1) problems.push(`${s} fora da tela (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`);
      else if (!top || !(el === top || el.contains(top))) problems.push(`${s} coberto por ${top && top.outerHTML.slice(0, 80)}`);
    }
    return problems;
  }, sel);

async function atEverySize(page, name, sel, { before, file } = {}) {
  const bad = [];
  for (const size of SIZES) {
    await page.setViewport(size);
    await sleep(350);
    if (before) await before(size);
    for (const p of await layoutProblems(page, sel)) bad.push(`${size.width}x${size.height}: ${p}`);
    if (file) await shot(page, `rooms-${file}-${size.width}x${size.height}.png`);
  }
  await page.setViewport(SIZES[0]);
  check(name, bad.length === 0, bad);
}

/** The first request for a seat never reaches the room (as when it restarts at that very moment): the screen connects again by itself. */
async function lostJoin(browser) {
  suite("Salas: o pedido de lugar que se perde");
  const lose = () => {
    const send = WebSocket.prototype.send;
    window.__joins = 0;
    WebSocket.prototype.send = function (data) {
      if (typeof data === "string" && data.includes('"type":"join"') && ++window.__joins === 1) return undefined;
      return send.call(this, data);
    };
  };
  const users = [];
  const raws = [];
  try {
    // an older game and a new one: the connection is the same code
    await Promise.all(
      [["uno", "Perdida Um"], ["damas", "Perdida Dois"]].map(async ([game, name]) => {
        const u = await newUser(browser, name, { shared: true });
        users.push(u);
        await u.page.evaluateOnNewDocument(lose);
        const room = code();
        await u.page.goto(BASE + path(game, room), { waitUntil: "domcontentloaded" });
        const ok = await seated(game, room, [name], 25000);
        check(`${game}: senta sozinho mesmo assim, no segundo pedido`, ok && (await u.page.evaluate(() => window.__joins)) === 2, await u.page.evaluate(() => window.__joins));
      }).concat(
        (async () => {
          // refused because the room is full: that is an answer, nobody keeps connecting
          const room = code();
          raws.push(rawPlayer(room, "damas", "Cheia Um"), rawPlayer(room, "damas", "Cheia Dois"));
          await Promise.all(raws.map((p) => p.waitFor((v) => v.players.length === 2)));
          const u = await newUser(browser, "Sobrou", { shared: true });
          users.push(u);
          await u.page.evaluateOnNewDocument(() => {
            const Real = WebSocket;
            window.__sockets = 0;
            window.WebSocket = class extends Real {
              constructor(url, protocols) {
                super(url, protocols);
                if (String(url).includes("/parties/")) window.__sockets++;
              }
            };
          });
          await u.page.goto(BASE + path("damas", room), { waitUntil: "domcontentloaded" });
          await waitSel(u.page, "[data-kit-lobby]", 30000);
          const before = await u.page.evaluate(() => window.__sockets);
          await sleep(7000);
          const after = await u.page.evaluate(() => window.__sockets);
          check("sala cheia: quem sobrou assiste sem ficar reconectando", before === after && before > 0, { before, after });
        })(),
      ),
    );
  } finally {
    raws.forEach((p) => p.ws.terminate());
    await Promise.all(users.map((u) => u.close().catch(() => {})));
  }
}

module.exports = async function roomsSuite({ browser }) {
  // This suite walks through games the kit doesn't warm up: Next compiles them all at once here.
  const t0 = Date.now();
  await Promise.all(
    ["/lobby", "/game/WARM", "/ludo/WARM", "/uno/WARM", "/dobble/WARM", "/forca/WARM", "/mimica/WARM", "/cara/WARM", "/domino/WARM"].map((p) =>
      fetch(`${BASE}${p}`, { headers: { cookie: `fodinha_gate=${GATE_COOKIE_VALUE}` }, redirect: "manual" }).catch(() => null)
    )
  );
  console.log(`  (rotas compiladas: ${Math.round((Date.now() - t0) / 1000)}s)`);

  const [ana, bia, caio, duda] = await Promise.all(["Ana", "Bia", "Caio", "Duda"].map((n) => newUser(browser, n)));
  const all = [ana, bia, caio, duda];
  const raws = [];
  const raw = (room, game, name) => {
    const p = rawPlayer(room, PARTY[game] || game, name);
    raws.push(p);
    return p.opened.then(() => p);
  };
  const open = (u, p) => u.page.goto(`${BASE}${p}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  const card = (game, room) => `[data-room="${game}:${room}"]`;
  const actionOn = (u, game, room) => u.page.$eval(card(game, room), (e) => e.getAttribute("data-room-action")).catch(() => null);
  const R = code();

  try {
    suite("Salas agora: lista no menu");
    check("sem login o servidor não conta nada", (await rooms(null)).status === 401 && (await rooms("inventado")).status === 401);
    await open(caio, "/lobby");
    await waitSel(caio.page, "[data-room-list]", 60000);
    check("sem salas, a tela diz que não tem nenhuma", (await caio.page.$eval("[data-room-list]", (e) => e.textContent)).includes("Nenhuma sala no momento"));

    await open(ana, path("ludo", R));
    await seated("ludo", R, ["Ana"]);
    await open(bia, path("ludo", R));
    check("a sala aberta aparece no servidor com quem está nela", await seated("ludo", R, ["Ana", "Bia"]), await rooms());
    check("e na tela de quem está no menu, sozinha (sem recarregar)", await soft(waitSel(caio.page, card("ludo", R), 15000)));
    check("com 'Entrar'", await soft(waitFor(async () => (await actionOn(caio, "ludo", R)) === "join", 8000, "Entrar")));
    await caio.page.setViewport(SIZES[0]);
    await shot(caio.page, "rooms-menu-1536x730.png");
    await press(caio.page, card("ludo", R));
    check("um clique e Caio está sentado na sala", (await everybodyAt([caio], path("ludo", R))) && (await seated("ludo", R, ["Ana", "Bia", "Caio"])), await entryOf("ludo", R));

    suite("Trocar de jogo no lobby");
    await waitSel(ana.page, '[data-change-game="lobby"]');
    check("só o host vê o botão", !(await bia.page.$("[data-change-game]")) && !(await caio.page.$("[data-change-game]")));
    await atEverySize(ana.page, "o botão cabe no lobby em todas as telas", '[data-change-game="lobby"]', { file: "lobby-ludo" });
    await press(ana.page, '[data-change-game="lobby"]');
    const offered = await ana.page.$$eval("[data-change-to]", (b) => b.map((x) => x.getAttribute("data-change-to")));
    check("a janela oferece os outros 20 jogos", offered.length === 20 && !offered.includes("ludo"), offered);
    check("sem escolher, não dá pra confirmar", await ana.page.$eval("[data-change-confirm]", (b) => b.disabled));
    check("no lobby não há aviso de partida", !(await ana.page.$('[data-change-warning="match"]')));
    await press(ana.page, '[data-change-to="cara"]');
    check("jogo de 2 vagas com 3 pessoas: avisa que 1 só assiste", /1 pessoa vai só assistir/.test((await ana.page.$eval('[data-change-warning="seats"]', (e) => e.textContent).catch(() => "")) || ""));
    await atEverySize(ana.page, "a janela cabe em todas as telas, com o botão de confirmar clicável", "[data-change-confirm]", { file: "janela" });
    await ana.page.keyboard.press("Escape");
    check("Esc fecha sem trocar", (await soft(ana.page.waitForSelector("[data-change-dialog]", { hidden: true, timeout: 5000 }))) && at(ana.page) === path("ludo", R));

    await changeTo(ana.page, "uno");
    check("todo mundo foi pro Uno, com o mesmo código", await everybodyAt([ana, bia, caio], path("uno", R)), [ana, bia, caio].map((u) => at(u.page)));
    check("nos mesmos lugares, Ana ainda é o host", (await seated("uno", R, ["Ana", "Bia", "Caio"])) && (await entryOf("uno", R)).host === "Ana", await entryOf("uno", R));
    const covered = await ana.page.evaluate(() => {
      const box = (e) => e && e.getBoundingClientRect();
      const [n, b] = [box(document.querySelector("[data-move-notice]")), box([...document.querySelectorAll("button")].find((x) => /Iniciar partida/.test(x.textContent)))];
      return !!n && !!b && n.bottom > b.top && n.top < b.bottom;
    });
    check("o aviso não cobre o botão de iniciar", !covered);
    check("aviso na tela de quem foi levado", await soft(waitFor(() => bia.page.evaluate(() => /Ana trocou o jogo: agora é Uno/.test(document.querySelector("[data-move-notice]")?.textContent || "")), 6000, "aviso")));
    await shot(bia.page, "rooms-aviso-1536x730.png");
    check("a sala antiga saiu da lista", !(await entryOf("ludo", R)));

    suite("Trocar de jogo com a partida rolando");
    await clickText(ana.page, "Iniciar partida");
    await waitFor(async () => (await entryOf("uno", R))?.phase === "playing", 15000, "a partida de Uno");
    await open(duda, "/lobby");
    check("a partida em andamento está na lista com 'Assistir'", await soft(waitFor(async () => (await actionOn(duda, "uno", R)) === "watch", 60000, "Assistir")));
    await press(duda.page, card("uno", R));
    check("Duda assiste pela lista, sem tirar o lugar de ninguém", (await everybodyAt([duda], path("uno", R))) && (await soft(waitFor(async () => (await entryOf("uno", R))?.watchers === 1, 10000, "1 assistindo"))), await entryOf("uno", R));
    check("no jogo também só o host vê o botão", !!(await ana.page.waitForSelector('[data-change-game="header"]', { timeout: 10000 }).catch(() => null)) && !(await bia.page.$("[data-change-game]")) && !(await duda.page.$("[data-change-game]")));
    await atEverySize(ana.page, "o botão cabe no topo da partida em todas as telas", '[data-change-game="header"]', { file: "partida-uno" });
    await press(ana.page, '[data-change-game="header"]');
    check("avisa que a partida acaba ali", !!(await ana.page.waitForSelector('[data-change-warning="match"]', { timeout: 5000 }).catch(() => null)));
    await press(ana.page, '[data-change-to="cara"]');
    // Bia reloads at the same moment: she comes back to the old address and must still arrive
    await Promise.all([press(ana.page, "[data-change-confirm]"), sleep(250).then(() => bia.page.reload({ waitUntil: "domcontentloaded" }).catch(() => {}))]);
    check("todos foram, inclusive quem assistia e quem estava recarregando a página", await everybodyAt(all, path("cara", R)), all.map((u) => at(u.page)));
    const two = await soft(waitFor(async () => (await entryOf("cara", R))?.players.length === 2 && (await entryOf("cara", R)).watchers === 2, 20000, "2 jogando, 2 assistindo"));
    const cara = await entryOf("cara", R);
    check("2 sentados (Ana é o host) e 2 assistindo", two && cara.host === "Ana" && cara.players[0].name === "Ana", cara);

    suite("Vaga que abre");
    const second = all.find((u) => u.name === cara.players[1].name);
    const watching = all.filter((u) => !cara.players.some((p) => p.name === u.name));
    await clickText(second.page, "Sair");
    check("quem assistia senta sozinho quando alguém sai", await soft(waitFor(async () => {
      const e = await entryOf("cara", R);
      return e?.players.length === 2 && watching.some((w) => e.players.some((p) => p.name === w.name));
    }, 15000, "a vaga ser ocupada")), await entryOf("cara", R));
    await open(second, "/lobby");
    check("e quem saiu vê a sala cheia com 'Assistir'", await soft(waitFor(async () => (await actionOn(second, "cara", R)) === "watch", 60000, "Assistir")));

    suite("Fodinha: sala de espera e troca");
    await open(second, path("ludo", R)); // an old link: ludo → uno → cara
    check("o link da primeira sala leva até a sala de agora", await everybodyAt([second], path("cara", R)), at(second.page));
    await soft(waitFor(async () => (await entryOf("cara", R))?.watchers === 2, 15000, "todos de volta"));
    await changeTo(ana.page, "fodinha");
    check("todos foram pra Fodinha", await everybodyAt(all, path("fodinha", R)), all.map((u) => at(u.page)));
    check("lá cabem os quatro sentados", await soft(waitFor(async () => {
      const e = await entryOf("fodinha", R);
      return e?.players.length === 4 && e.players.every((p) => p.connected) && e.host === "Ana" && e.watchers === 0;
    }, 20000, "4 sentados")), await entryOf("fodinha", R));
    const seats = (u) => u.page.$$eval("[data-fodinha-seat]", (els) => els.map((e) => e.getAttribute("data-fodinha-seat")));
    const order = (await entryOf("fodinha", R)).players.map((p) => p.name);
    check("a tela de cada um mostra os mesmos lugares", (await Promise.all(all.map(seats))).every((s) => s.join() === order.join()), await Promise.all(all.map(seats)));
    check("só o host começa a partida", !!(await ana.page.$("[data-fodinha-start]")) && !(await bia.page.$("[data-fodinha-start]")));
    await atEverySize(ana.page, "a sala de espera cabe em todas as telas", '[data-change-game="lobby"]', { file: "lobby-fodinha" });

    // dragging a seat
    const box = await (await ana.page.$(`[data-fodinha-seat="${order[0]}"]`)).boundingBox();
    const down = await (await ana.page.$(`[data-fodinha-seat="${order[1]}"]`)).boundingBox();
    await ana.page.mouse.move(box.x + 60, box.y + box.height / 2);
    await ana.page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      await ana.page.mouse.move(box.x + 60, box.y + box.height / 2 + ((down.y - box.y) * 1.1 * i) / 12);
      await sleep(30);
    }
    await ana.page.mouse.up();
    const swapped = [order[1], order[0], ...order.slice(2)];
    check("arrastar muda a ordem dos lugares pra todo mundo", await soft(waitFor(async () => (await Promise.all(all.map(seats))).every((s) => s.join() === swapped.join()), 6000, "a ordem nova")), await Promise.all(all.map(seats)));
    check("e a coroa continua com Ana", (await entryOf("fodinha", R)).host === "Ana");

    await press(ana.page, "[data-fodinha-start]");
    check("a partida começa pros quatro", await soft(waitFor(async () => (await entryOf("fodinha", R))?.phase === "playing" && (await Promise.all(all.map((u) => u.page.$("[data-fodinha-lobby]")))).every((x) => !x), 15000, "a partida")));
    await waitSel(ana.page, '[data-change-game="header"]');
    await sleep(1500);
    await atEverySize(ana.page, "o botão cabe na mesa da Fodinha em todas as telas", '[data-change-game="header"]', { file: "partida-fodinha" });
    await bia.page.reload({ waitUntil: "domcontentloaded" });
    check("recarregar no meio da partida volta pra mesa", await soft(waitFor(async () => (await entryOf("fodinha", R))?.players.every((p) => p.connected) && !(await bia.page.$("[data-fodinha-lobby]")) && !!(await bia.page.$("button")), 20000, "Bia de volta")));

    // everybody votes to end: the end panel also offers the change
    for (const u of [ana, bia]) {
      await clickText(u.page, "Encerrar").catch(() => {});
      await sleep(400);
    }
    const over = await soft(waitFor(async () => (await entryOf("fodinha", R))?.phase === "over", 8000, "o fim da partida"));
    if (check("a votação encerra a partida (2 de 4)", over, await entryOf("fodinha", R))) {
      await waitSel(ana.page, '[data-change-game="panel"]');
      await sleep(1200);
      check("no painel do fim, só o host tem 'Trocar de jogo'", !(await bia.page.$('[data-change-game="panel"]')));
      await atEverySize(ana.page, "o painel do fim cabe em todas as telas", '[data-change-game="panel"]', {
        file: "fim",
        before: () => ana.page.$eval('[data-change-game="panel"]', (e) => e.scrollIntoView({ block: "nearest" })),
      });
    }

    suite("Código em uso no outro jogo e volta pro primeiro");
    await raw(R, "dobble", "Vizinho");
    await changeTo(ana.page, "dobble");
    await soft(waitFor(() => all.every((u) => at(u.page).startsWith("/dobble/")), 30000, "todos no Dobble"));
    const other = at(ana.page).split("/")[2];
    check("a sala do Dobble com esse código era de outra pessoa: o grupo vai junto pra outra", other !== R && all.every((u) => at(u.page) === path("dobble", other)), all.map((u) => at(u.page)));
    check("e o vizinho continua sozinho na dele", (await entryOf("dobble", R)).players.map((p) => p.name).join() === "Vizinho");
    check("os quatro sentados, Ana de host", await soft(waitFor(async () => {
      const e = await entryOf("dobble", other);
      return e?.players.length === 4 && e.players.every((p) => p.connected) && e.host === "Ana";
    }, 20000, "4 no Dobble")), await entryOf("dobble", other));
    await changeTo(ana.page, "ludo");
    check("de volta ao Ludo (a sala antiga do Ludo não prende ninguém)", await everybodyAt(all, path("ludo", other)), all.map((u) => at(u.page)));
    await seated("ludo", other, (await entryOf("ludo", other))?.players.map((p) => p.name) ?? []);
    await ana.page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
    await sleep(2500);
    check("o Voltar do navegador não reabre uma sala por onde o grupo já passou", !/\/(uno|cara|game|dobble)\//.test(at(ana.page)), at(ana.page));

    suite("Lista cheia e os outros jogos");
    const L = code();
    const games = ["uno", "forca", "mimica", "domino", "adedonha", "banco", "fodinha"];
    for (const g of games) await raw(L, g, `Dono ${g}`);
    for (const n of ["Um", "Dois", "Tres", "Quatro", "Cinco", "Seis"]) await raw(L, "fodinha", n);
    await raw(L, "cara", "Par A");
    await raw(L, "cara", "Par B");
    await open(caio, "/lobby");
    await soft(waitFor(() => caio.page.$eval("[data-room-list]", (e) => Number(e.getAttribute("data-room-list")) >= 9), 60000, "9 salas na lista"));
    const visible = () => caio.page.$$eval("[data-room]", (els) => els.filter((e) => e.getClientRects().length > 0).length);
    const short = [await visible()];
    await caio.page.setViewport(SIZES[3]);
    await sleep(400);
    short.push(await visible());
    await shot(caio.page, "rooms-lista-curta-412x780.png");
    await caio.page.setViewport(SIZES[0]);
    check("lista comprida não empurra os jogos: 6 salas no computador, 3 no celular", short.join() === "6,3", short);
    await press(caio.page, "[data-room-list-toggle]");
    await soft(waitFor(async () => (await visible()) >= 9, 5000, "todas as salas"));
    const listed = await caio.page.$$eval("[data-room]", (els) => els.map((e) => [e.getAttribute("data-room"), e.getAttribute("data-room-action")]));
    check("todas as salas aparecem", games.concat("cara").every((g) => listed.some(([k]) => k === `${g}:${L}`)), listed);
    check("a de 2 vagas cheia é 'Assistir'; a Fodinha com 7 ainda é 'Entrar'", listed.some(([k, a]) => k === `cara:${L}` && a === "watch") && listed.some(([k, a]) => k === `fodinha:${L}` && a === "join"), listed);
    check("dá pra entrar vem antes de só assistir", listed.findIndex(([, a]) => a === "watch") > listed.map(([, a]) => a).lastIndexOf("join"), listed);
    await sleep(600);
    await atEverySize(caio.page, "a lista cabe em todas as telas", `[data-room="fodinha:${L}"]`, {
      file: "lista",
      before: () => caio.page.$eval(`[data-room="fodinha:${L}"]`, (e) => e.scrollIntoView({ block: "center" })),
    });
    raws.forEach((p) => p.close());
    check("salas que esvaziam somem da tela sozinhas", await soft(waitFor(() => caio.page.$$eval("[data-room]", (els) => els.every((e) => /^ludo:/.test(e.getAttribute("data-room")))), 15000, "a lista esvaziar")), await rooms());

    // the button in the lobby of every other game, one group walking through all of them
    await Promise.all([bia, caio, duda].map((u) => open(u, "/lobby")));
    const W = code();
    await open(ana, path("dobble", W));
    for (const g of ["forca", "mimica", "monopoly", "banco", "domino", "adedonha", "cara", "rabisco", "conchavo", "memoria", "damas", "minas", "vinteum", "botao", "sinuca", "minigolfe", "trivia"]) {
      await changeTo(ana.page, g);
      const there = await everybodyAt([ana], path(g, W), 60000);
      const button = there && (await soft(waitSel(ana.page, '[data-change-game="lobby"]', 30000)));
      await ana.page.setViewport(SIZES[4]);
      await sleep(400);
      const bad = button ? await layoutProblems(ana.page, '[data-change-game="lobby"]') : ["sem botão"];
      await shot(ana.page, `rooms-lobby-${g}-360x650.png`);
      await ana.page.setViewport(SIZES[0]);
      check(`${g}: chega, continua host e o botão cabe na tela de 360x650`, there && button && bad.length === 0, { at: at(ana.page), bad });
    }

    await lostJoin(browser);

    suite("Salas: sem erros na tela");
    for (const u of all) check(`nenhum erro de página com ${u.name}`, realErrors(u).length === 0, realErrors(u).slice(0, 3));
  } finally {
    raws.forEach((p) => p.ws.terminate());
    await Promise.all(all.map((u) => u.close().catch(() => {})));
  }
};
module.exports.lostJoin = lostJoin;

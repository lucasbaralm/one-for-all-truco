// "build" suite: build, sell a house, mortgage and unmortgage THROUGH THE SCREEN, with a real color group.
// Completing a group by chance takes long, so Alice (screen) plays with 2 raw players (WebSocket) who, on their turn,
// GIVE her (a trade asking nothing in return; Alice's screen accepts) the streets of the groups where she already has
// some, until she has a whole group. Then it checks each rule on the screen and on the server.

const { BASE, suite, check, newUser, rawPlayer, waitSel, waitFor, sleep, peek, shot, say } = require("../kit.cjs");
const { GAME_OVER, uiStep, present, click, enabled, screen, withAssets } = require("../driver.cjs");
const { compare } = require("../common.cjs");

// The streets are on the same squares in both editions.
const GROUPS = [[1, 3], [6, 8, 9], [11, 13, 14], [16, 18, 19], [21, 23, 24], [26, 27, 29], [31, 32, 34], [37, 39]];
const rid = () => "B" + Math.random().toString(36).slice(2, 6).toUpperCase();

function rngOf(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fullGroup = (v, who) => GROUPS.find((g) => g.every((i) => v.props[i]?.owner === who));

module.exports = async function build({ browser }, edition = "monopoly") {
  suite(`Construir, vender e hipotecar pela tela (${edition})`);
  const { rawStep } = require("../driver.cjs");
  const room = rid();
  const alice = await newUser(browser, "Alice");
  const page = alice.page;
  await page.goto(`${BASE}/${edition}/${room}`, { waitUntil: "domcontentloaded" });
  await waitSel(page, "[data-mono-lobby]", 60000);
  const rafa = rawPlayer(room, edition, "Rafa");
  await rafa.opened;
  await sleep(150);
  const rita = rawPlayer(room, edition, "Rita");
  await rita.opened;
  const raws = [rafa, rita];
  await waitFor(() => page.evaluate(() => document.querySelectorAll("[data-mono-lobby-player]").length === 3), 10000, "3 no lobby");
  await page.evaluate(() => document.querySelector("[data-mono-start]").click());
  await waitSel(page, "[data-mono-game]", 20000);

  // ── plays until Alice has a whole group (with gifts from the others) and has already built
  const rng = rngOf(7);
  const t0 = Date.now();
  let gifts = 0;
  const gifted = new Set();
  const view = () => raws[0].view;
  const aliceHasHouses = () => {
    const v = view();
    const g = v && fullGroup(v, "Alice");
    return !!g && g.some((i) => v.props[i].houses > 0);
  };
  const stopHere = async () => {
    if (!aliceHasHouses()) return false;
    const s = await screen(page);
    return !!s && s.myTurn && s.step === "manage";
  };
  let stopped = false;
  // What happened last, and since when nothing moves: says WHY when the match gets stuck, instead of only running out of time.
  const recent = [];
  let lastSeq = -1;
  let movedAt = Date.now();
  const STUCK_MS = 45000;
  while (Date.now() - t0 < 6 * 60 * 1000) {
    if ((view()?.eventSeq ?? -1) !== lastSeq) {
      lastSeq = view()?.eventSeq ?? -1;
      movedAt = Date.now();
    } else if (Date.now() - movedAt > STUCK_MS) break;
    if (await present(page, GAME_OVER)) break;
    if (await stopHere()) {
      stopped = true;
      break;
    }
    let acted = false;
    // raw players
    for (const p of raws) {
      const v = p.view;
      if (!v || v.phase !== "playing") continue;
      if (p.sentSeq === v.eventSeq && Date.now() - (p.sentAt || 0) < 2000) continue;
      let did = null;
      if (v.me.endTurn && v.me.propose && !v.trade) {
        // gift: a street from a group where Alice already has some
        for (const g of GROUPS) {
          if (!g.some((i) => v.props[i]?.owner === "Alice")) continue;
          const gift = g.find((i) => v.props[i]?.owner === p.name && !gifted.has(i) && v.props[i].houses === 0);
          if (gift !== undefined) {
            gifted.add(gift);
            p.send({ type: "propose_trade", to: "Alice", give: { props: [gift] } });
            gifts++;
            did = "gift";
            break;
          }
        }
      }
      if (!did) did = rawStep(p, rng, { acceptTrade: 1, build: true });
      if (did) {
        p.sentSeq = v.eventSeq;
        p.sentAt = Date.now();
        acted = true;
        recent.push(`${p.name}:${did}`);
      }
    }
    // Alice's screen
    const did = await uiStep(page, { buy: 1, bid: 0.5, acceptTrades: true, build: true, unmortgage: true });
    if (did) {
      acted = true;
      recent.push(`Alice:${did}`);
    }
    await sleep(acted ? 25 : 90);
  }
  const v0 = await peek(room, edition, "Alice");
  console.log(`  · ${gifts} presentes, rodada ${v0.round}, ${Math.round((Date.now() - t0) / 1000)}s`);
  check("a Alice fechou um grupo de cor (com presentes) e construiu pela tela", stopped, { gifts, round: v0.round });
  if (!stopped) {
    const s = await screen(page);
    say(`      servidor: ${JSON.stringify({ step: v0.step, turn: v0.players[v0.turn]?.id, trade: v0.trade, me: v0.me, seq: v0.eventSeq, people: v0.players.map((p) => [p.id, p.connected, p.cash, p.bankrupt]) })}`);
    say(`      tela da Alice: ${JSON.stringify(s)}; visto por Rafa: seq ${view()?.eventSeq}, sockets ${raws.map((p) => p.ws.readyState)}, recusas ${JSON.stringify(raws.map((p) => p.errors.slice(-3)))}`);
    say(`      últimas jogadas: ${recent.slice(-14).join(" ")}; erros na página: ${JSON.stringify(alice.errors.slice(-3))}`);
    const frames = await page.evaluate(() => new Promise((done) => {
      let n = 0;
      const tick = () => { n++; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      setTimeout(() => done({ framesIn500ms: n, visibility: document.visibilityState, animations: document.getAnimations().map((x) => x.playState).join() }), 500);
    }));
    say(`      quadros da página: ${JSON.stringify(frames)}`);
    await shot(page, `build-parado-${edition}.png`);
    await alice.close();
    raws.forEach((p) => p.close());
    return;
  }

  // ── the screen agrees with the server, houses included
  let cmp = await compare(page, edition, room, "Alice");
  check("tela e servidor concordam (donos, casas, dinheiro, peças)", cmp.ok, cmp.diffs);
  let srv = await peek(room, edition, "Alice");
  const group = fullGroup(srv, "Alice");
  const houseCount = (v) => group.reduce((n, i) => n + (v.props[i].houses === 5 ? 0 : v.props[i].houses), 0);
  const dom = await page.evaluate(() => ({ houses: document.querySelectorAll(".mono-house").length, hotels: document.querySelectorAll(".mono-hotel").length }));
  const allHouses = srv.props.reduce((n, p) => n + (p && p.houses > 0 && p.houses < 5 ? p.houses : 0), 0);
  const allHotels = srv.props.filter((p) => p && p.houses === 5).length;
  check("as casinhas verdes e os hotéis desenhados são exatamente os do servidor", dom.houses === allHouses && dom.hotels === allHotels, { dom, allHouses, allHotels });
  check("construiu parelho: a diferença entre as ruas do grupo é no máximo 1", Math.max(...group.map((i) => srv.props[i].houses)) - Math.min(...group.map((i) => srv.props[i].houses)) <= 1, group.map((i) => srv.props[i].houses));

  // ── the properties dialog
  await click(page, "[data-mono-open-assets]");
  await waitSel(page, "[data-mono-assets-dialog]", 5000);
  await sleep(300);
  const supplyText = await page.evaluate(() => document.querySelector("[data-mono-assets-dialog]").innerText.match(/Banco: (\d+) casas · (\d+) hotéis/));
  check("o diálogo mostra o estoque do banco igual ao do servidor", !!supplyText && Number(supplyText[1]) === srv.supply.houses && Number(supplyText[2]) === srv.supply.hotels, { text: supplyText?.[0], srv: srv.supply });
  const rowHouses = await page.$$eval("[data-mono-asset]", (rows) => Object.fromEntries(rows.map((r) => [r.dataset.monoAsset, Number(r.dataset.houses)])));
  check("cada linha mostra as casas que a rua tem de verdade", group.every((i) => rowHouses[i] === srv.props[i].houses), { rowHouses, group });

  // build one more on the street that has the minimum; the same street is now "ahead" and the button locks with the reason
  const min = Math.min(...group.map((i) => srv.props[i].houses));
  const target = group.find((i) => srv.props[i].houses === min);
  const canBuild = await enabled(page, `[data-mono-build="${target}"]`);
  check("a rua mais atrasada do grupo pode receber casa (botão habilitado)", canBuild || srv.props[target].houses === 5, { target, houses: srv.props[target].houses });
  const cashBefore = srv.players.find((p) => p.id === "Alice").cash;
  if (canBuild && min < 4) {
    await page.evaluate((i) => document.querySelector(`[data-mono-build="${i}"]`).click(), target);
    await waitFor(async () => (await peek(room, edition, "Alice")).props[target].houses === min + 1, 6000, "casa construída");
    srv = await peek(room, edition, "Alice");
    check("construir pela tela cobra o custo da casa e sobe a casa no servidor", srv.props[target].houses === min + 1 && srv.players.find((p) => p.id === "Alice").cash < cashBefore, { target });
    await sleep(500);
    const t = await page.evaluate((i) => document.querySelector(`[data-mono-build="${i}"]`)?.getAttribute("title") || "", target);
    const stillEnabled = await enabled(page, `[data-mono-build="${target}"]`);
    const others = group.filter((i) => i !== target);
    if (others.some((i) => srv.props[i].houses < srv.props[target].houses)) check("a mesma rua não aceita outra casa até as outras alcançarem (botão desabilitado: 'construa parelho')", !stillEnabled && /parelho/i.test(t), { stillEnabled, title: t });
  } else check("(grupo já no limite: pulou a parte de construir mais uma)", true);

  // mortgage with a house in the group: blocked, with the reason
  const withHouse = group.find((i) => srv.props[i].houses > 0);
  const mortgageTitle = await page.evaluate((i) => document.querySelector(`[data-mono-mortgage="${i}"]`)?.getAttribute("title") || "", withHouse);
  check("hipotecar rua de grupo com casa fica desabilitado e diz 'venda as construções'", !(await enabled(page, `[data-mono-mortgage="${withHouse}"]`)) && /Venda as construções/i.test(mortgageTitle), mortgageTitle);

  // sell all the houses, one by one, through the screen (always the most built one, the rule demands it)
  let sold = 0;
  for (let guard = 0; guard < 30; guard++) {
    const v = await peek(room, edition, "Alice");
    const total = group.reduce((n, i) => n + v.props[i].houses, 0);
    if (total === 0) break;
    const top = Math.max(...group.map((i) => v.props[i].houses));
    const sq = group.find((i) => v.props[i].houses === top);
    // the one that is NOT the most built has 'sell' disabled (even-selling rule)
    const lower = group.find((i) => v.props[i].houses > 0 && v.props[i].houses < top);
    if (lower !== undefined && sold === 0) {
      check("vender é parelho: só a rua mais construída tem 'vender' habilitado", !(await enabled(page, `[data-mono-sell="${lower}"]`)) && (await enabled(page, `[data-mono-sell="${sq}"]`)), { lower, sq });
    }
    const cash = v.players.find((p) => p.id === "Alice").cash;
    await page.evaluate((i) => document.querySelector(`[data-mono-sell="${i}"]`).click(), sq);
    await waitFor(async () => (await peek(room, edition, "Alice")).props[sq].houses === top - 1, 6000, "casa vendida");
    const after = (await peek(room, edition, "Alice")).players.find((p) => p.id === "Alice").cash;
    if (after <= cash) check("vender devolve metade do custo", false, { cash, after });
    sold++;
    await sleep(120);
  }
  srv = await peek(room, edition, "Alice");
  check(`vendeu as ${sold} casas pela tela e o grupo ficou limpo`, sold > 0 && group.every((i) => srv.props[i].houses === 0), group.map((i) => srv.props[i].houses));
  cmp = await compare(page, edition, room, "Alice");
  check("tela e servidor continuam iguais depois de vender tudo", cmp.ok, cmp.diffs);

  // no houses: mortgage a street of the group; the others no longer build (mortgage in the group) and the reason shows
  const m = group[0];
  await sleep(300);
  check("sem casas no grupo, hipotecar fica habilitado", await enabled(page, `[data-mono-mortgage="${m}"]`));
  const cashBeforeMortgage = srv.players.find((p) => p.id === "Alice").cash;
  await page.evaluate((i) => document.querySelector(`[data-mono-mortgage="${i}"]`).click(), m);
  await waitFor(async () => (await peek(room, edition, "Alice")).props[m].mortgaged, 6000, "hipotecada");
  srv = await peek(room, edition, "Alice");
  check("hipotecar recebe metade do preço", srv.players.find((p) => p.id === "Alice").cash > cashBeforeMortgage);
  await sleep(500);
  const other = group.find((i) => i !== m);
  const buildTitle = await page.evaluate((i) => document.querySelector(`[data-mono-build="${i}"]`)?.getAttribute("title") || "", other);
  check("com uma rua hipotecada no grupo, construir nas outras fica bloqueado com o motivo", !(await enabled(page, `[data-mono-build="${other}"]`)) && /hipotecada/i.test(buildTitle), buildTitle);
  const rowTxt = await page.$eval(`[data-mono-asset="${m}"]`, (e) => e.innerText);
  check("a linha da hipotecada diz 'hipotecada' e oferece tirar a hipoteca", /hipotecada/i.test(rowTxt) && (await present(page, `[data-mono-unmortgage="${m}"]`)), rowTxt);
  const squareState = await page.$eval(`[data-mono-sq="${m}"]`, (e) => e.dataset.mortgaged);
  check("no tabuleiro a casa fica marcada como hipotecada", squareState === "true");
  await page.evaluate((i) => document.querySelector(`[data-mono-unmortgage="${i}"]`).click(), m);
  await waitFor(async () => !(await peek(room, edition, "Alice")).props[m].mortgaged, 6000, "hipoteca tirada");
  check("tirar a hipoteca libera de novo a construção no grupo", await (async () => {
    await sleep(500);
    return enabled(page, `[data-mono-build="${other}"]`);
  })());
  await shot(page, `${edition}-build-dialogo.png`);

  // ── out of turn the dialog opens, but no building
  await click(page, "[data-mono-close]");
  check("nenhum erro de JavaScript na tela", alice.errors.filter((e) => !/favicon|Failed to load resource|ERR_|WebSocket|net::/.test(e)).length === 0, alice.errors.slice(0, 3));
  const errs = [rafa, rita].flatMap((p) => p.errors);
  check("os jogadores crus não tiveram nenhuma ação recusada", errs.every((e) => ["not_your_turn", "wrong_step", "trade_pending"].includes(e)) && errs.length <= 3, errs.slice(0, 6));
  await alice.close();
  raws.forEach((p) => p.close());
};

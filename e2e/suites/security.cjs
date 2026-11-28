// "security" suite: the fixes from the 2026-11-28 security review, end to end against the real stack.
//   • Site gate: a hand-made cookie (the old fodinha_gate=1) is refused; a wrong password gives nothing; the right
//     one gives a signed httpOnly cookie that opens the site.
//   • Fodinha hands: two players on raw WebSockets play from the blind one-card round into round 2. Every state each
//     one receives must hide the other's hand (and, in the blind round, show the other's card and hide their own).
//     A spectator receives no hand. The room status answer (GET /parties/main/<room>) says only exists/phase.
//   • Fodinha lobby: "Criar Sala" opens a fresh room without touching the Supabase rooms table.
//   • Fodinha through the screen (Modo Teste, me + 3 bots): in the blind round the server sends the bots' cards and
//     NOT mine; I play my unknown card by dragging it to the table (no client-side guess), and the game reaches
//     round 2 with no console errors.
// The database lockdown (history only with the server key, nobody touching `rooms`) is checked by run.cjs after
// ALL suites, from what the fake Supabase refused.

const { BASE, PORTS, GATE_PASSWORD, GATE_COOKIE_VALUE, suite, check, newUser, waitFor, waitSel, sleep, shot, peek, rawPlayer } = require("../kit.cjs");

const code = () => Array.from({ length: 4 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random() * 26)]).join("");
const hidden = (c) => c && c.suit === "hidden";
const turnOf = (v) => v.players[v.currentPlayerIndex] && v.players[v.currentPlayerIndex].id;
const roomStatus = (room) => fetch(`http://localhost:${PORTS.party}/parties/main/${room}`).then(async (r) => ({ status: r.status, text: await r.text() }));

/** One move for a raw player whose turn it is (shuffle, a legal bet, or the first card). Acts once per situation. */
function rawStep(p, acted) {
  const v = p.view;
  if (!v || turnOf(v) !== p.name) return;
  const key = JSON.stringify([v.phase, v.currentRoundCards, v.currentPlayerIndex, v.tableCards.length, v.players.map((x) => [x.bet, x.cards.length])]);
  if (acted[p.name] === key) return;
  acted[p.name] = key;
  if (v.phase === "shuffling") p.send({ type: "shuffle", playerId: p.name, style: "random" });
  else if (v.phase === "betting") {
    const others = v.players.filter((x) => x.id !== p.name);
    const closing = others.every((x) => x.bet !== null);
    const forbidden = closing ? v.currentRoundCards - others.reduce((s, x) => s + (x.bet || 0), 0) : null;
    p.send({ type: "bet", playerId: p.name, bet: forbidden === 0 ? 1 : 0 });
  } else if (v.phase === "playing") p.send({ type: "play_card", playerId: p.name, cardIndex: 0 });
}

async function dragFirstCardToTable(page) {
  const card = await page.$("[data-hand-card]");
  const table = await page.$(".rounded-full.border-dashed");
  if (!card || !table) return false;
  const cb = await card.boundingBox();
  const tb = await table.boundingBox();
  if (!cb || !tb) return false;
  await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
  await page.mouse.down();
  await page.mouse.move(cb.x + cb.width / 2, cb.y - 30, { steps: 5 });
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 15 });
  await page.mouse.up();
  return true;
}

module.exports = async function security({ browser }) {
  // ── site gate ─────────────────────────────────────────────────────────────
  suite("Segurança: portão do site");
  {
    const ctx = await browser.createIncognitoBrowserContext();
    const p = await ctx.newPage();
    await p.setCookie({ name: "fodinha_gate", value: "1", url: BASE });
    await p.goto(`${BASE}/lobby`, { waitUntil: "domcontentloaded", timeout: 120000 });
    check("cookie feito à mão (o antigo fodinha_gate=1) cai no portão", new URL(p.url()).pathname === "/gate", p.url());
    await waitSel(p, "#gate-password", 60000);
    await p.type("#gate-password", "senha-errada");
    await p.click('button[type="submit"]');
    const refused = await waitFor(() => p.evaluate(() => /Senha incorreta/.test(document.body.innerText)), 10000, "a senha errada ser recusada").catch(() => false);
    check("senha errada é recusada e não dá cookie", refused && !(await p.cookies()).some((c) => c.name === "fodinha_gate" && c.value !== "1"));
    await p.click("#gate-password", { clickCount: 3 });
    await p.type("#gate-password", GATE_PASSWORD);
    await p.click('button[type="submit"]');
    const left = await waitFor(() => new URL(p.url()).pathname !== "/gate", 20000, "sair do portão").catch(() => false);
    const cookie = (await p.cookies()).find((c) => c.name === "fodinha_gate");
    check("senha certa: sai do portão com um cookie assinado e httpOnly", left && !!cookie && /^[0-9a-f]{64}$/.test(cookie.value) && cookie.httpOnly, cookie && { value: cookie.value.slice(0, 8), httpOnly: cookie.httpOnly });
    check("o cookie é o que o servidor assina com a senha do portão", !!cookie && cookie.value === GATE_COOKIE_VALUE);
    await p.goto(`${BASE}/lobby/ludo`, { waitUntil: "domcontentloaded" });
    check("com o cookie assinado as páginas abrem", new URL(p.url()).pathname !== "/gate", p.url());
    await ctx.close();
  }

  // ── Fodinha: each connection only gets its own hand ────────────────────────
  suite("Segurança: Fodinha, cada um recebe só a própria mão");
  {
    const room = code();
    const before = await roomStatus(room);
    check("sala nova: o servidor diz que não tem partida", before.status === 200 && JSON.parse(before.text).exists === false, before);
    const ana = rawPlayer(room, "main", "Ana");
    const beto = rawPlayer(room, "main", "Beto");
    const seen = { Ana: [], Beto: [] };
    for (const p of [ana, beto]) {
      p.ws.on("message", (d) => {
        const m = JSON.parse(d.toString());
        if (m.type === "state") seen[p.name].push(m.state);
      });
    }
    await Promise.all([ana.opened, beto.opened]);
    ana.send({ type: "start_game", players: [{ id: "Ana", name: "Ana" }, { id: "Beto", name: "Beto" }] });
    const acted = {};
    const reachedRound2 = await waitFor(
      () => {
        rawStep(ana, acted);
        rawStep(beto, acted);
        return [ana, beto].every((p) => p.view && p.view.currentRoundCards >= 2 && p.view.phase === "playing");
      },
      120000,
      "a rodada 2"
    ).catch(() => false);
    check("as duas pessoas jogaram da rodada às cegas até a rodada 2", reachedRound2, { ana: ana.view && [ana.view.phase, ana.view.currentRoundCards], errors: ana.errors.concat(beto.errors) });

    for (const [me, other] of [["Ana", "Beto"], ["Beto", "Ana"]]) {
      const blind = seen[me].filter((s) => s.currentRoundCards === 1 && s.players.find((p) => p.id === me).cards.length > 0);
      const normal = seen[me].filter((s) => s.currentRoundCards >= 2 && s.players.find((p) => p.id === me).cards.length > 0);
      const okBlind = blind.every((s) => s.players.find((p) => p.id === me).cards.every(hidden) && s.players.find((p) => p.id === other).cards.every((c) => !hidden(c)));
      const okNormal = normal.every((s) => s.players.find((p) => p.id === me).cards.every((c) => !hidden(c)) && s.players.find((p) => p.id === other).cards.every(hidden));
      check(`${me}, rodada às cegas: vê a carta de ${other} e NÃO a própria (${blind.length} estados)`, blind.length > 0 && okBlind);
      check(`${me}, rodada 2: vê as próprias cartas e só a QUANTIDADE das de ${other} (${normal.length} estados)`, normal.length > 0 && okNormal);
    }
    const zed = await peek(room, "main", "Zed");
    check("quem só assiste não recebe mão nenhuma na rodada 2", zed.players.every((p) => p.cards.every(hidden)), zed.players.map((p) => p.cards.length));
    const during = await roomStatus(room);
    const body = JSON.parse(during.text);
    check("com partida: o servidor diz que tem, e a fase, sem nenhuma carta", body.exists === true && typeof body.phase === "string" && !/suit|cards|hearts|clubs/.test(during.text), during.text);
    ana.close();
    beto.close();
  }

  // ── Fodinha lobby: create a room without the rooms table ───────────────────
  suite("Segurança: Fodinha, Criar Sala sem a tabela rooms");
  {
    const u = await newUser(browser, "Cria");
    const notFound = [];
    u.page.on("response", (res) => {
      if (res.status() === 404) notFound.push(res.url());
    });
    await u.page.goto(`${BASE}/lobby/fodinha`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitFor(() => u.page.evaluate(() => [...document.querySelectorAll("button")].some((b) => /Criar Sala/.test(b.innerText) && !b.disabled)), 60000, "o botão Criar Sala");
    await u.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Criar Sala/.test(b.innerText)).click());
    const went = await waitFor(() => /^\/game\/[A-Z]{4}$/.test(new URL(u.page.url()).pathname), 20000, "ir pra sala nova").catch(() => false);
    check("Criar Sala leva pra uma sala nova (código de 4 letras)", went, u.page.url());
    // The Fodinha waiting room uses Supabase Realtime (presence), which the fake Supabase doesn't have: that
    // WebSocket failing is expected here. So are 404s from the room server's root, which the health check pings
    // on purpose. Anything else is a real error.
    await sleep(1500);
    const expected404 = (url) => url === `http://localhost:${PORTS.party}/` || url.includes("/realtime/");
    const realErrors = u.errors.filter((e) => !/realtime\/v1\/websocket/.test(e) && !/status of 404/.test(e));
    check("nenhum erro no console (fora o Realtime que o Supabase de mentira não tem)", realErrors.length === 0, realErrors.slice(0, 3));
    check("os únicos 404 são o ping do servidor de jogo", notFound.every(expected404), notFound.filter((x) => !expected404(x)));
    await u.close();
  }

  // ── Fodinha through the screen (Modo Teste) ────────────────────────────────
  suite("Segurança: Fodinha pela tela (eu + 3 bots)");
  {
    const room = code();
    const u = await newUser(browser, "Lia");
    const page = u.page;
    await page.goto(`${BASE}/game/${room}?test=1`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitSel(page, ".rounded-full.border-dashed", 90000);
    let blindChecked = false;
    let blindPlayed = false;
    let lastAction = 0;
    const done = await waitFor(
      async () => {
        const v = await peek(room, "main", "Lia").catch(() => null);
        if (!v) return false;
        if (v.currentRoundCards >= 2 && (v.phase === "betting" || v.phase === "playing")) return true;
        const me = v.players.find((p) => p.id === "Lia");
        const mine = turnOf(v) === "Lia";
        if (v.currentRoundCards === 1 && me && me.cards.length === 1 && !blindChecked) {
          blindChecked = true;
          const bots = v.players.filter((p) => p.id !== "Lia");
          check("rodada às cegas: o servidor NÃO me manda a minha carta", me.cards.every(hidden));
          check("rodada às cegas: o servidor me manda a carta de cada bot", bots.every((p) => p.cards.length === 1 && !hidden(p.cards[0])));
          await shot(page, "fodinha-as-cegas-1536x730.png");
        }
        if (!mine || Date.now() - lastAction < 900) return false;
        lastAction = Date.now();
        if (v.phase === "shuffling") {
          await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Riffle/.test(b.innerText))?.click());
        } else if (v.phase === "betting") {
          await page.evaluate(() => {
            const h = [...document.querySelectorAll("h3")].find((x) => /Quantas você faz/.test(x.innerText));
            const b = h && [...h.parentElement.querySelectorAll("button")].find((x) => !x.disabled);
            b?.click();
          });
        } else if (v.phase === "playing" && v.tableCards.length < v.players.length) {
          if (v.currentRoundCards === 1) blindPlayed = true;
          await dragFirstCardToTable(page);
        }
        return false;
      },
      240000,
      "a rodada 2 pela tela"
    ).catch(() => false);
    check("joguei pela tela da rodada às cegas até a rodada 2", done);
    check("na rodada às cegas joguei a minha carta sem saber qual era (o servidor aceitou)", blindChecked && blindPlayed);
    await shot(page, "fodinha-rodada-2-1536x730.png");
    check("nenhum erro no console", u.errors.length === 0, u.errors.slice(0, 3));
    await u.close();
  }
};

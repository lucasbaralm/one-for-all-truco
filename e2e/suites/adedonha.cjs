// "adedonha" suite: three people play a whole Adedonha (Stop) match THROUGH THE SCREEN, each in their own Chrome,
// and the numbers on screen are checked against the server at every step. It covers:
//   • lobby settings (rounds, time, a custom category) reaching everyone, and only the host changing them;
//   • answers kept secret while writing (from the other players and from a spectator), saved on the server;
//   • STOP only with every field filled, and a keystroke typed right before someone else's STOP still counting
//     (the client flushes its answers and the server keeps a short grace window);
//   • a repeated answer worth 5 (case and punctuation ignored), a wrong first letter worth 0, an empty field worth 0;
//   • the table annulling an answer with a majority of "não vale" (one vote of two is not enough);
//   • a round ending on the timer, and a reload mid-round restoring the answers;
//   • the results, the totals, the game over, the match_history row;
//   • the layout of the writing and review screens at real usable screen sizes (PNGs in e2e/out/).
// Works at any SPEED: with the fast default (8) it picks the longest writing time (180 s) so there is time to type.
//   node e2e/run.cjs adedonha

const { BASE, suite, check, newUser, waitSel, sleep, shot, peek, waitFor } = require("../kit.cjs");

const VIEWPORTS = [
  { name: "1536x730", w: 1536, h: 730 },
  { name: "1366x633", w: 1366, h: 633 },
  { name: "960x945", w: 960, h: 945 },
  { name: "412x780", w: 412, h: 780 },
  { name: "360x650", w: 360, h: 650 },
];
const DESKTOP = { width: 1536, height: 730 };
// The room timers are divided by SPEED: pick a writing time that still leaves a few seconds to type.
const SECONDS = Number(process.env.SPEED || 8) > 3 ? 180 : 60;

const rid = () => "A" + Math.random().toString(36).slice(2, 6).toUpperCase();
const attr = (page, sel, name) => page.$eval(sel, (e, n) => e.getAttribute(n), name).catch(() => null);
const phaseOf = (page) => attr(page, "[data-adedonha-phase]", "data-adedonha-phase");
const view = (room, name) => peek(room, "adedonha", name);

async function waitPhase(users, phase, ms = 90000) {
  for (const u of users) await waitFor(async () => (await phaseOf(u.page)) === phase, ms, `${u.name} na fase "${phase}"`);
}

async function typeAnswer(page, cid, text) {
  const sel = `input[data-adedonha-input="${cid}"]`;
  await page.$eval(sel, (e) => e.scrollIntoView({ block: "center" }));
  await page.click(sel, { clickCount: 3 });
  await page.type(sel, text);
}

async function clickWhenEnabled(page, sel, ms = 10000) {
  await waitFor(() => page.$eval(sel, (e) => !e.disabled).catch(() => false), ms, `${sel} habilitado`);
  await page.$eval(sel, (e) => e.scrollIntoView({ block: "center" }));
  await page.click(sel);
}

/** A first letter that is NOT the round's letter (for answers that must be worth 0). */
const otherLetter = (L) => (L === "Z" ? "B" : "Z");

/** Every cell's points on a page's review/results screen. */
const uiPoints = (page) =>
  page.$$eval("[data-adedonha-answer]", (els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-adedonha-answer"), Number(e.getAttribute("data-points"))])));

/** At one size: nothing overflows sideways, and each selector is on screen and reachable once scrolled to. */
async function layoutAt(page, vp, sels, label) {
  await page.setViewport({ width: vp.w, height: vp.h });
  await sleep(700);
  const m = await page.evaluate((sels) => {
    // The Next.js dev tools badge (bottom left) only exists in `next dev`: it is not part of the game screen.
    document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none"));
    const out = { overflowX: document.documentElement.scrollWidth - window.innerWidth, items: {} };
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
    return out;
  }, sels);
  check(`${label} @${vp.name}: nada vaza pro lado`, m.overflowX <= 1, m.overflowX);
  for (const [s, v] of Object.entries(m.items)) check(`${label} @${vp.name}: ${s} na tela e clicável`, v === "ok", v);
  await shot(page, `adedonha-${label}-${vp.name}.png`);
}

module.exports = async function adedonha({ browser, stack }) {
  const room = rid();
  const alice = await newUser(browser, "Alice");
  const bruno = await newUser(browser, "Bruno");
  const carla = await newUser(browser, "Carla");
  const all = [alice, bruno, carla];
  try {
    // ── lobby ───────────────────────────────────────────────────────────────
    suite("Adedonha: lobby");
    await alice.page.goto(`${BASE}/adedonha/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(alice.page, "[data-adedonha-start]", 90000);
    for (const u of [bruno, carla]) await u.page.goto(`${BASE}/adedonha/${room}`, { waitUntil: "domcontentloaded" });
    await waitFor(async () => (await view(room, "Alice")).players.length === 3, 30000, "3 pessoas na sala");
    let v = await view(room, "Alice");
    check("quem entrou primeiro é o host", v.hostId === "Alice", v.hostId);

    await alice.page.click('[data-rounds="3"]');
    await alice.page.click(`[data-seconds="${SECONDS}"]`);
    await alice.page.type("[data-adedonha-custom-input]", "Time de futebol");
    await alice.page.click("[data-adedonha-custom-add]");
    await waitFor(async () => {
      const s = await view(room, "Bruno");
      return s.settings.rounds === 3 && s.settings.seconds === SECONDS && s.categories.some((c) => c.label === "Time de futebol");
    }, 10000, "os ajustes chegarem ao servidor");
    check(`os ajustes do host valem no servidor (3 rodadas, ${SECONDS} s, categoria nova)`, true);
    const brunoSees = await waitFor(() => bruno.page.evaluate(() => document.body.innerText.includes("Time de futebol")), 8000, "a categoria nova na tela do Bruno").catch(() => false);
    check("a categoria nova aparece na tela de quem não é host", brunoSees);
    const brunoCanStart = await bruno.page.$eval("[data-adedonha-start]", (e) => !e.disabled).catch(() => false);
    check("só o host tem o botão de começar", !brunoCanStart);
    const brunoRounds = await bruno.page.$eval('[data-rounds="5"]', (e) => !e.disabled).catch(() => false);
    check("quem não é host não muda os ajustes", !brunoRounds);
    await shot(alice.page, "adedonha-lobby-1536x730.png");

    await alice.page.click("[data-adedonha-start]");

    const totals = { Alice: 0, Bruno: 0, Carla: 0 };
    const used = [];
    for (let r = 1; r <= 3; r++) {
      // ── writing ─────────────────────────────────────────────────────────
      suite(`Adedonha: rodada ${r} (${r === 1 ? "STOP e anulação" : r === 2 ? "acaba no tempo" : "recarregar no meio"})`);
      await waitPhase(all, "writing");
      const s0 = await view(room, "Alice");
      const L = s0.letter;
      const cats = s0.categories.map((c) => c.id);
      const last = cats[cats.length - 1];
      check("a rodada tem as 9 categorias (8 padrão + a nova)", cats.length === 9 && cats.includes("custom1"), cats);
      check("a letra na tela é a do servidor", (await attr(alice.page, "[data-adedonha-letter]", "data-adedonha-letter")) === L, L);
      check("a letra não repete na partida", !!L && !used.includes(L), { L, used });
      check("letras difíceis ficam de fora", !"KWXY".includes(L), L);
      used.push(L);

      const ans = { Alice: {}, Bruno: {}, Carla: {} };
      cats.forEach((c, i) => {
        ans.Alice[c] = `${L}alice${r}${i}`;
        ans.Bruno[c] = `${L}bruno${r}${i}`;
        ans.Carla[c] = `${L}carla${r}${i}`;
      });
      ans.Bruno[cats[0]] = `${ans.Alice[cats[0]].toUpperCase()}!`; // the same answer, other case + punctuation
      ans.Carla[cats[1]] = `${otherLetter(L)}errado${r}`; // wrong first letter
      if (r === 1) ans.Bruno[last] = ""; // left empty

      if (r === 3) {
        // Bruno types half, reloads, and his answers must come back from the server.
        const half = cats.slice(0, 4);
        for (const c of half) await typeAnswer(bruno.page, c, ans.Bruno[c]);
        await sleep(900);
        await bruno.page.reload({ waitUntil: "domcontentloaded" });
        await waitPhase([bruno], "writing", 30000);
        const restored = await waitFor(
          () => bruno.page.evaluate((exp) => exp.every(([c, t]) => document.querySelector(`input[data-adedonha-input="${c}"]`)?.value === t), half.map((c) => [c, ans.Bruno[c]])),
          10000,
          "as respostas do Bruno voltarem"
        ).catch(() => false);
        check("recarregar no meio da rodada devolve as respostas já digitadas", restored);
        for (const c of cats.slice(4)) await typeAnswer(bruno.page, c, ans.Bruno[c]);
      } else {
        for (const c of cats) if (ans.Bruno[c]) await typeAnswer(bruno.page, c, ans.Bruno[c]);
      }
      const carlaLater = r === 1 ? [last] : [];
      for (const c of cats) if (!carlaLater.includes(c)) await typeAnswer(carla.page, c, ans.Carla[c]);
      for (const c of cats) await typeAnswer(alice.page, c, ans.Alice[c]);
      await sleep(900);

      const secret = ans.Alice[cats[3]];
      const bv = await view(room, "Bruno");
      check("enquanto escrevem, o Bruno não recebe nenhuma resposta da Alice", !JSON.stringify(bv).includes(secret) && bv.board === null);
      const zv = await view(room, "Zed");
      check("quem só assiste também não recebe respostas", !JSON.stringify(zv).includes(secret) && zv.myAnswers === null && zv.board === null);
      const av = await view(room, "Alice");
      check("o servidor guardou as respostas da Alice", cats.every((c) => av.myAnswers && av.myAnswers[c] === ans.Alice[c]));
      check("os outros veem quantos campos a Alice preencheu (não o quê)", bv.players.find((p) => p.id === "Alice").filled === cats.length, bv.players);

      if (r === 1) {
        const brunoStop = await bruno.page.$eval("[data-adedonha-stop]", (e) => e.disabled).catch(() => null);
        check("o STOP fica travado pra quem tem campo vazio", brunoStop === true, brunoStop);
        // Carla's last keystrokes and Alice's STOP at the same time: the answer must still count.
        await typeAnswer(carla.page, last, ans.Carla[last]);
        await clickWhenEnabled(alice.page, "[data-adedonha-stop]");
      } else if (r === 2) {
        // Layout of the writing screen while the clock runs (nobody presses STOP this round).
        for (const vp of VIEWPORTS) await layoutAt(alice.page, vp, ["[data-adedonha-letter]", "[data-adedonha-timer]", `input[data-adedonha-input="${cats[0]}"]`, `input[data-adedonha-input="${last}"]`, "[data-adedonha-stop]"], "escrevendo");
        await alice.page.setViewport(DESKTOP);
      } else {
        await clickWhenEnabled(bruno.page, "[data-adedonha-stop]");
      }

      // ── review ──────────────────────────────────────────────────────────
      await waitPhase(all, "review", 120000);
      let sv = await view(room, "Alice");
      const reason = r === 2 ? "time" : "stop";
      check(`a rodada acabou por ${reason === "time" ? "tempo" : "STOP"}`, sv.stopReason === reason && sv.stoppedBy === (r === 1 ? "Alice" : r === 3 ? "Bruno" : null), { reason: sv.stopReason, by: sv.stoppedBy });
      // The STOP / "Tempo esgotado" banner only lives for the short grace window, so check the history line instead.
      const witness = r === 3 ? alice : bruno;
      const why = r === 1 ? "Alice gritou STOP!" : r === 3 ? "Bruno gritou STOP!" : "Tempo esgotado";
      const whyShown = await waitFor(() => witness.page.evaluate((t) => document.body.innerText.includes(t), why), 8000, why).catch(() => false);
      check(`o histórico conta por que a rodada parou ("${why}")`, whyShown);
      const B = sv.board;
      for (const p of ["Alice", "Bruno", "Carla"]) {
        const lost = cats.filter((c) => (ans[p][c] || "") !== B[p][c].answer);
        check(`${p}: todas as respostas chegaram inteiras`, lost.length === 0, lost.map((c) => [c, ans[p][c], B[p][c].answer]));
      }
      if (r === 1) check("a resposta digitada no instante do STOP de outra pessoa valeu", B.Carla[last].answer === ans.Carla[last]);
      check("resposta repetida vale 5 pros dois (maiúsculas e pontuação não contam)", B.Alice[cats[0]].points === 5 && B.Bruno[cats[0]].points === 5, [B.Alice[cats[0]], B.Bruno[cats[0]]]);
      check("letra errada vale 0", B.Carla[cats[1]].points === 0 && B.Carla[cats[1]].check !== "ok", B.Carla[cats[1]]);
      check("resposta única vale 10", B.Alice[cats[2]].points === 10, B.Alice[cats[2]]);
      if (r === 1) check("campo vazio vale 0", B.Bruno[last].points === 0, B.Bruno[last]);

      if (r === 1) {
        const target = `Carla:${cats[2]}`;
        check("ninguém marca a própria resposta", !(await carla.page.$(`[data-adedonha-flag="${target}"]`)));
        await alice.page.$eval(`[data-adedonha-flag="${target}"]`, (e) => e.scrollIntoView({ block: "center" }));
        await alice.page.click(`[data-adedonha-flag="${target}"]`);
        await waitFor(async () => (await view(room, "Alice")).board.Carla[cats[2]].flags === 1, 8000, "o primeiro voto");
        sv = await view(room, "Alice");
        check("1 voto de 2 ainda não anula", !sv.board.Carla[cats[2]].annulled && sv.board.Carla[cats[2]].points === 10, sv.board.Carla[cats[2]]);
        await bruno.page.$eval(`[data-adedonha-flag="${target}"]`, (e) => e.scrollIntoView({ block: "center" }));
        await bruno.page.click(`[data-adedonha-flag="${target}"]`);
        await waitFor(async () => (await view(room, "Alice")).board.Carla[cats[2]].annulled, 8000, "a anulação");
        const annulledOnScreen = await waitFor(
          () => carla.page.$eval(`[data-adedonha-answer="${target}"]`, (e) => e.getAttribute("data-annulled") === "true" && e.getAttribute("data-points") === "0").catch(() => false),
          8000,
          "a anulação na tela da Carla"
        ).catch(() => false);
        check("2 votos de 2 anulam, e a Carla vê a resposta valendo 0", annulledOnScreen);
      }
      if (r === 2) {
        for (const vp of VIEWPORTS.filter((x) => x.name !== "1366x633" && x.name !== "960x945")) await layoutAt(alice.page, vp, [`[data-adedonha-card="${cats[0]}"]`, `[data-adedonha-flag="Bruno:${cats[2]}"]`, "[data-adedonha-ready]"], "conferindo");
        await alice.page.setViewport(DESKTOP);
      }

      sv = await view(room, "Alice");
      for (const u of all) {
        const ui = await uiPoints(u.page);
        const diff = Object.entries(ui).filter(([k, pts]) => {
          const [p, c] = k.split(":");
          return sv.board[p][c].points !== pts;
        });
        check(`${u.name}: os pontos de cada resposta na tela batem com o servidor`, Object.keys(ui).length === 3 * cats.length && diff.length === 0, { n: Object.keys(ui).length, diff });
      }

      // ── results ─────────────────────────────────────────────────────────
      for (const u of all) {
        if ((await phaseOf(u.page)) !== "review") continue; // the review timer may have closed it already (high SPEED)
        await clickWhenEnabled(u.page, "[data-adedonha-ready]").catch(() => {});
      }
      await waitFor(async () => (await view(room, "Alice")).results.length >= r, 30000, "o resultado da rodada");
      sv = await view(room, "Alice");
      const roundPts = sv.results[r - 1].points;
      for (const p of ["Alice", "Bruno", "Carla"]) totals[p] += roundPts[p];
      if (sv.phase === "results") {
        const shown = await alice.page.$eval("[data-adedonha-round-points]", (els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-adedonha-round-points"), e.textContent]))).catch(() => ({}));
        if (Object.keys(shown).length) check("os pontos da rodada na tela batem com o servidor", ["Alice", "Bruno", "Carla"].every((p) => (shown[p] || "").includes(String(roundPts[p]))), { shown, srv: roundPts });
      }
      check("o placar acumulado é a soma das rodadas", ["Alice", "Bruno", "Carla"].every((p) => sv.players.find((x) => x.id === p).score === totals[p]), { totals, srv: sv.players.map((p) => [p.id, p.score]) });
    }

    // ── game over ───────────────────────────────────────────────────────────
    suite("Adedonha: fim de jogo");
    await waitPhase(all, "game_over", 60000);
    const fv = await view(room, "Alice");
    check("a classificação está em ordem de pontos", fv.standings.every((s, i, a) => i === 0 || a[i - 1].score >= s.score), fv.standings);
    check("a classificação tem os totais das rodadas", fv.standings.every((s) => s.score === totals[s.playerId]), { totals, st: fv.standings });
    const scoresOnScreen = await alice.page.$$eval("[data-adedonha-score]", (els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-adedonha-score"), Number((e.firstElementChild?.firstElementChild ?? e).textContent.replace(/\D/g, ""))])));
    check("os totais na tela batem com o servidor", ["Alice", "Bruno", "Carla"].every((p) => scoresOnScreen[p] === totals[p]), { scoresOnScreen, totals });
    for (const u of all) {
      const txt = await u.page.evaluate(() => document.body.innerText);
      const won = fv.winnerId === u.name;
      check(`${u.name} vê o resultado do próprio ponto de vista`, won ? /Você venceu/i.test(txt) : /Você ficou em|empate/i.test(txt), txt.slice(0, 200));
    }
    await shot(alice.page, "adedonha-fim-1536x730.png");
    await waitFor(() => stack.mock.history.some((h) => h.room_id === `ADEDONHA:${room}`), 10000, "a linha do histórico").catch(() => {});
    const row = stack.mock.history.find((h) => h.room_id === `ADEDONHA:${room}`);
    check("a partida foi pro histórico com o prefixo ADEDONHA:", !!row);
    if (row) {
      const winner = fv.players.find((p) => p.id === fv.winnerId);
      check("o histórico tem o vencedor e os pontos de cada um", row.winner_name === winner.name && fv.standings.every((s) => row.players_summary.some((x) => x.name === s.name && x.score === s.score)), row);
    }
    for (const u of all) check(`${u.name}: nenhum erro no console`, u.errors.length === 0, u.errors.slice(0, 3));
  } finally {
    for (const u of all) await u.close();
  }
};

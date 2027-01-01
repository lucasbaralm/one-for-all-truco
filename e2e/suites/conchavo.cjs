// "conchavo" suite: whole Conchavo matches THROUGH THE SCREEN, each person in their own Chrome, compared with what the
// server says at every step. It covers:
//   • the page of the game and a match against bots until the end panel and the history row;
//   • three people: a lie that is doubted, a truth that is doubted, a block that everybody lets through, coins and allies
//     on every screen equal to the server's, only my own buttons say "tenho" or "blefe";
//   • somebody watching (no hand, no buttons), a reload in the middle, the characters one tap away;
//   • 6 players at the real screen sizes: nothing overflows and every button of a decision can be clicked.
//   node e2e/run.cjs conchavo

const { BASE, suite, check, newUser, waitSel, clickSel, sleep, shot, peek, waitFor, text, exists } = require("../kit.cjs");

const VIEWPORTS = [[1536, 730], [1366, 633], [960, 945], [412, 780], [360, 650]];
const DESKTOP = { width: 1536, height: 730 };
const code = () => "C" + Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
const view = (room, name = "Olheiro") => peek(room, "conchavo", name);
const soft = (p) => p.then(() => true, () => false);
const hideBadge = (page) => page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none")));
const picture = async (page, file) => {
  await hideBadge(page);
  await shot(page, `conchavo-${file}.png`);
};

/** What this screen shows, to compare with the server. */
const screen = (page) =>
  page.evaluate(() => {
    const table = document.querySelector(".cv-table");
    if (!table) return null;
    const me = document.querySelector("[data-my-coins]");
    return {
      step: Number(table.dataset.step),
      panel: document.querySelector("[data-panel]").dataset.panel,
      coins: me ? Number(me.dataset.myCoins) : null,
      hand: [...document.querySelectorAll("[data-ally]")].map((e) => e.dataset.ally),
      rivals: Object.fromEntries([...document.querySelectorAll("[data-rival]")].map((e) => [e.dataset.rival, [Number(e.dataset.coins), Number(e.dataset.allies)]])),
      buttons: [...document.querySelectorAll("[data-panel] button")].filter((b) => !b.disabled).map((b) => ({ ...b.dataset })),
    };
  });
/** Waits for the screen to reach the step the server is on. */
const sync = (u, step) => waitFor(async () => (await screen(u.page))?.step >= step, 6000, `a tela de ${u.name} chegar no passo ${step}`);
const press = (u, sel) => clickSel(u.page, `${sel}:not([disabled])`);

/** One decision of whoever plays alone: whatever is simplest that keeps the match going. */
async function decide(page) {
  return page.evaluate(() => {
    const on = (sel) => [...document.querySelectorAll(`[data-panel] ${sel}`)].find((b) => !b.disabled);
    const b =
      on("[data-target]") ?? on('[data-action="escandalo"]') ?? on("[data-action][data-honesty=honest]") ?? on('[data-action="vaquinha"]') ?? on('[data-action="bico"]') ??
      on("[data-reply=block][data-honesty=honest]") ?? on("[data-reply=pass]") ?? on("[data-lose]") ?? on("[data-ransom=pay]") ?? on("[data-give]");
    b?.click();
    return b ? JSON.stringify({ ...b.dataset }) : null;
  });
}

const layoutProblems = (page) =>
  page.evaluate(() => {
    const bad = [];
    const [W, H] = [innerWidth, innerHeight];
    if (document.documentElement.scrollWidth > W) bad.push(`rola pro lado: ${document.documentElement.scrollWidth}`);
    const inside = (e, what) => {
      const r = e.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) bad.push(`${what} fora da tela (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`);
      return r;
    };
    for (const e of document.querySelectorAll("[data-panel] button")) {
      const what = `botão ${JSON.stringify({ ...e.dataset })}`;
      const r = inside(e, what);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!e.disabled && !e.contains(hit)) bad.push(`${what} coberto por ${hit?.className}`);
      if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) bad.push(`${what} corta o texto (${e.scrollWidth}x${e.scrollHeight} em ${e.clientWidth}x${e.clientHeight})`);
    }
    for (const e of document.querySelectorAll("[data-rival], .cv-hand-card, .cv-scene, .cv-panel")) inside(e, e.className);
    const boxes = [".cv-rivals", ".cv-scene", ".cv-me"].map((s) => [s, document.querySelector(s).getBoundingClientRect()]);
    for (const [a, r] of boxes) for (const [b, q] of boxes) if (a < b && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) bad.push(`${a} em cima de ${b}`);
    const scene = document.querySelector(".cv-scene-in");
    if (scene.scrollHeight > scene.clientHeight + 2) bad.push(`a cena corta o texto (${scene.scrollHeight} em ${scene.clientHeight})`);
    const reveal = document.querySelector("[data-reveal]")?.getBoundingClientRect();
    const panel = document.querySelector(".cv-panel").getBoundingClientRect();
    if (reveal && reveal.right > panel.left + 1 && reveal.bottom > panel.top + 1) bad.push("a revelação cobre os botões");
    return { panel: document.querySelector("[data-panel]").dataset.panel, bad: bad.slice(0, 6) };
  });

module.exports = async function conchavoSuite({ browser, stack }) {
  const people = await Promise.all(["Ana Con", "Bia Con", "Caio Con", "Zeca Con"].map((n) => newUser(browser, n, { viewport: DESKTOP })));
  const [ana, bia, caio, zeca] = people;
  const seated = [ana, bia, caio];
  const by = (id) => seated.find((u) => u.name === id);
  try {
    suite("Conchavo: página do jogo e partida contra bots");
    await ana.page.goto(`${BASE}/lobby`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitSel(ana.page, 'a[href="/lobby/conchavo"]', 60000);
    await ana.page.$eval('a[href="/lobby/conchavo"]', (e) => e.scrollIntoView({ block: "center" }));
    await sleep(4000);
    await picture(ana.page, "menu");
    await ana.page.goto(`${BASE}/lobby/conchavo`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitSel(ana.page, "[data-kit-playbots]", 60000);
    await ana.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "2").click());
    await waitFor(async () => (await text(ana.page, "[data-kit-playbots]")) === "Jogar contra 2 bots", 5000, "escolher 2 bots");
    await clickSel(ana.page, "[data-kit-playbots]");
    await waitSel(ana.page, ".cv-table", 90000);
    const solo = new URL(ana.page.url()).pathname.split("/").pop();
    const first = await view(solo, ana.name);
    check("a partida começa sozinha com 2 bots, 2 moedas e 2 aliados", first.phase === "playing" && first.players.length === 3 && first.hand.length === 2, first.players);
    let moves = 0;
    const seen = new Set();
    const began = Date.now();
    while (Date.now() - began < 240000) {
      if ((await ana.page.$eval("[data-kit-game]", (e) => e.dataset.phase)) === "game_over") break;
      const panel = (await screen(ana.page))?.panel;
      if (panel && panel !== "wait" && !seen.has(panel)) {
        await sleep(250);
        await picture(ana.page, `solo-${panel}`);
        seen.add(panel);
      }
      if (await decide(ana.page)) moves++;
      await sleep(140);
    }
    check("a partida contra bots vai até o fim pela tela", (await view(solo)).phase === "game_over", { moves, seen: [...seen] });
    await waitFor(() => ana.page.evaluate(() => document.body.textContent.includes("Jogar de novo")), 8000, "painel do fim");
    await sleep(900);
    await picture(ana.page, "fim");
    const row = () => stack.mock.history.find((h) => h.room_id === `CONCHAVO:${solo}`);
    check("foi para o histórico, com a colocação de cada um", (await soft(waitFor(row, 6000, "linha do histórico"))) && row().players_summary.map((p) => p.score).join() === "1,2,3", row());
    await ana.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Jogar de novo")).click());
    check("Jogar de novo começa outra na hora", await soft(waitFor(async () => { const n = await view(solo); return n.phase === "playing" && n.gameNumber === first.gameNumber + 1; }, 8000, "segunda partida")));

    suite("Conchavo: três pessoas e alguém assistindo");
    const room = code();
    await ana.page.goto(`${BASE}/conchavo/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, "[data-kit-start]", 60000);
    for (const u of [bia, caio]) {
      await u.page.goto(`${BASE}/conchavo/${room}`, { waitUntil: "domcontentloaded" });
      await waitSel(ana.page, `[data-seat="${u.name}"]`, 60000);
    }
    await sleep(400);
    await picture(ana.page, "sala");
    await clickSel(ana.page, "[data-kit-start]");
    await Promise.all(seated.map((u) => waitSel(u.page, ".cv-table", 30000)));
    await zeca.page.goto(`${BASE}/conchavo/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(zeca.page, "[data-kit-watching]", 60000);

    const now = () => view(room);
    /** Every screen shows the server's coins and allies, and my hand is only on mine. */
    const compare = async (what) => {
      const v = await now();
      const problems = [];
      for (const u of people) {
        const mine = await view(room, u.name);
        const ok = await soft(waitFor(async () => {
          const s = await screen(u.page);
          const me = v.players.find((p) => p.id === u.name);
          return s.coins === (me ? me.coins : null) && s.hand.join() === mine.hand.map((c) => c.char).join() && v.players.every((p) => p.id === u.name || s.rivals[p.id]?.join() === [p.coins, p.allies].join());
        }, 4000, what));
        if (!ok) problems.push([u.name, await screen(u.page)]);
      }
      check(`${what}: moedas e aliados iguais aos do servidor em todas as telas`, problems.length === 0, problems);
    };
    await compare("no começo");
    const watching = await screen(zeca.page);
    check("quem assiste não tem mão nem botões", watching.hand.length === 0 && watching.buttons.length === 0 && watching.coins === null, watching);

    /** Answers everything on the table until it is somebody's turn again; whoever is in `says` answers what is there. */
    const settle = async (says = {}) => {
      for (let i = 0; i < 40; i++) {
        const v = await now();
        if (v.phase !== "playing" || v.step.k === "action") return v;
        const { step, stepNo } = v;
        const who = by(step.who ?? step.waiting.find((id) => says[id]) ?? step.waiting[0]);
        await sync(who, stepNo);
        if (step.k === "react" || step.k === "block") {
          const sel = says[who.name] ?? "[data-reply=pass]";
          delete says[who.name];
          await press(who, sel);
        } else await press(who, step.k === "lose" ? "[data-lose]" : step.k === "swap" ? "[data-give]" : "[data-ransom=pay]");
        await waitFor(async () => { const n = await now(); return n.stepNo !== stepNo || (n.step.waiting && !n.step.waiting.includes(who.name)); }, 6000, `a resposta de ${who.name}`);
        if (says.after) await says.after(who, step);
      }
      throw new Error("a mesa não anda");
    };
    const declareOn = async (u, action, target) => {
      await sync(u, (await now()).stepNo);
      await press(u, `[data-action="${action}"]`);
      if (await soft(waitFor(async () => (await screen(u.page)).buttons.some((b) => b.target), 500, "alvos"))) {
        await picture(u.page, "alvo");
        await clickSel(u.page, `[data-rival="${target}"]:not([disabled])`);
      }
    };
    const KIND = { sanfoneiro: "chapeu", fofoqueira: "espiar", trambiqueiro: "trambique", boiadeiro: "boiada", benzedeira: "benzer", delegada: "multa" };
    const done = {};
    for (let turn = 0; turn < 14 && !(done.lie && done.truth && done.block); turn++) {
      const v = await now();
      if (v.phase !== "playing") break;
      const actor = by(v.turn);
      const others = v.players.filter((p) => p.allies > 0 && p.id !== actor.name);
      const mine = await view(room, actor.name);
      const has = (c) => mine.hand.some((x) => x.char === c);
      const canUse = (a) => mine.actions.find((o) => o.action === a).enabled;
      await sync(actor, v.stepNo);
      if (!done.marks) {
        const s = await screen(actor.page);
        const wrong = s.buttons.filter((b) => b.action && b.honesty !== "free" && (b.honesty === "honest") !== has(Object.keys(KIND).find((c) => KIND[c] === b.action)));
        check("meus botões dizem certo o que é verdade e o que é blefe", wrong.length === 0 && s.buttons.length >= 5, wrong);
        await picture(actor.page, "minha-vez");
        // A reload in the middle of my turn.
        await actor.page.reload({ waitUntil: "domcontentloaded" });
        await waitSel(actor.page, "[data-action=bico]", 30000);
        check("recarregar no meio da vez devolve a mesma mão e os botões", (await screen(actor.page)).hand.join() === mine.hand.map((c) => c.char).join(), await screen(actor.page));
        await clickSel(actor.page, '[aria-label="Personagens"]');
        await waitSel(actor.page, "[data-character=delegada]");
        check("os 6 personagens a um toque", (await actor.page.$$("[data-character]")).length === 6);
        await picture(actor.page, "personagens");
        await clickSel(actor.page, '[role=dialog] [aria-label="Fechar"]');
        done.marks = true;
      }
      const lie = Object.keys(KIND).find((c) => !has(c) && canUse(KIND[c]) && c !== "boiadeiro");
      const truth = Object.keys(KIND).find((c) => has(c) && canUse(KIND[c]));
      const target = others.find((p) => p.coins >= 2)?.id ?? others[0].id;
      if (!done.lie && lie) {
        await declareOn(actor, KIND[lie], target);
        await waitFor(async () => (await now()).step.k === "react", 5000, "a declaração");
        const doubter = by(others[0].id);
        await sync(doubter, (await now()).stepNo);
        const before = await screen(doubter.page);
        check("quem ouve não recebe a pista de que é blefe", !before.buttons.some((b) => b.reply === "doubt" && b.honesty !== "free") && before.buttons.some((b) => b.reply === "doubt"), before.buttons);
        await picture(doubter.page, "reacao");
        await settle({
          [doubter.name]: "[data-reply=doubt]",
          after: async (who, step) => {
            if (who !== doubter || step.k !== "react" || done.lieShown) return;
            done.lieShown = true;
            const shows = await Promise.all(people.map((u) => soft(waitSel(u.page, "[data-reveal=lie]", 2500))));
            check("a mentira aparece em todas as telas, a de quem assiste também", shows.every(Boolean), shows);
            await sleep(1500);
            await picture(doubter.page, "mentira");
          },
        });
        const after = await now();
        check("quem mentiu perdeu um aliado, e as moedas não mudaram", after.players.find((p) => p.id === actor.name).allies === v.players.find((p) => p.id === actor.name).allies - 1 && after.players.every((p, i) => p.coins === v.players[i].coins || p.allies === 0), after.players);
        await compare("depois da mentira");
        done.lie = true;
      } else if (!done.truth && truth) {
        await declareOn(actor, KIND[truth], target);
        await waitFor(async () => (await now()).step.k === "react", 5000, "a declaração");
        const doubter = by(others[others.length - 1].id);
        await settle({
          [doubter.name]: "[data-reply=doubt]",
          after: async (who, step) => {
            if (who !== doubter || step.k !== "react" || done.truthShown) return;
            done.truthShown = true;
            check("a verdade aparece na tela de quem assiste", await soft(waitSel(zeca.page, "[data-reveal=truth]", 2500)));
            await sleep(1500);
            await picture(zeca.page, "verdade-assistindo");
          },
        });
        const after = await now();
        check("quem duvidou da verdade perdeu um aliado", after.players.find((p) => p.id === doubter.name).allies === v.players.find((p) => p.id === doubter.name).allies - 1, after.players);
        await compare("depois da verdade");
        done.truth = true;
      } else if (!done.block && canUse("vaquinha")) {
        await declareOn(actor, "vaquinha");
        await waitFor(async () => (await now()).step.k === "react", 5000, "a vaquinha");
        const blocker = by(others[0].id);
        await sync(blocker, (await now()).stepNo);
        await press(blocker, "[data-reply=block][data-char=delegada]");
        await waitFor(async () => (await now()).step.k === "block", 5000, "barrar");
        await sync(actor, (await now()).stepNo);
        check("quem foi barrado pode duvidar de quem barrou", (await screen(actor.page)).buttons.some((b) => b.reply === "doubt") && (await text(actor.page, "[data-story]")).includes("Delegada"));
        await picture(actor.page, "barrada");
        const after = await settle();
        check("vaquinha barrada: ninguém ganha nada", after.players.every((p, i) => p.coins === v.players[i].coins), after.players);
        await compare("depois da barrada");
        done.block = true;
      } else {
        await declareOn(actor, mine.actions.find((a) => a.action === "bico").enabled ? "bico" : "escandalo", target);
        await waitFor(async () => (await now()).stepNo !== v.stepNo, 5000, "a jogada");
        await settle();
      }
    }
    check("a mesa passou por mentira, verdade e barrada", done.lie && done.truth && done.block, done);

    suite("Conchavo: 6 na mesa, nos tamanhos de tela de verdade");
    const enter = async () => {
      await ana.page.goto("about:blank");
      await ana.page.goto(`${BASE}/conchavo/${code()}B?bots=5&level=easy`, { waitUntil: "domcontentloaded" });
      await waitSel(ana.page, ".cv-table", 60000);
    };
    /** Waits for one kind of decision of mine, answering the others; false = I am out. */
    const until = async (panel) => {
      const end = Date.now() + 60000;
      while (Date.now() < end) {
        const s = await screen(ana.page);
        if (s?.panel === panel && s.buttons.length > 0) return true;
        if ((await ana.page.$eval("[data-my-allies]", (e) => e.dataset.myAllies).catch(() => "1")) === "0") return false;
        if (s && s.panel !== "wait") await decide(ana.page);
        await sleep(80);
      }
      return false;
    };
    await enter();
    for (const [w, h] of VIEWPORTS) {
      await ana.page.setViewport({ width: w, height: h });
      for (const panel of ["action", "react"]) {
        // The table goes on by itself: measure again if the step changed under the ruler.
        let seen = null;
        for (let i = 0; i < 6 && seen?.panel !== panel; i++) {
          while (!(await until(panel))) await enter();
          await sleep(350);
          seen = await layoutProblems(ana.page);
          if (seen.panel === panel) await picture(ana.page, `${panel}-${w}x${h}`);
        }
        check(`${w}x${h}: tudo cabe e dá pra clicar (${panel === "action" ? "minha vez" : "reação"})`, seen.panel === panel && seen.bad.length === 0, seen);
        // The fullest cases, which a random match may not show: 5 targets to pick from, and 4 answers to a long story.
        const full = await ana.page.evaluate(async (kind) => {
          const box = () => document.querySelector(".cv-choices");
          if (kind === "action") {
            const b = [...document.querySelectorAll("[data-action]")].find((e) => !e.disabled && ["espiar", "trambique", "multa"].includes(e.dataset.action));
            b?.click();
            await new Promise((r) => setTimeout(r, 60));
          }
          const first = box()?.querySelector("button");
          if (!first || (kind === "action" && !box().dataset.aiming)) return false;
          while (box().querySelectorAll("button").length < (kind === "action" ? 6 : 4)) box().insertBefore(first.cloneNode(true), first);
          if (kind === "react") document.querySelector("[data-story]").textContent = "Robô Tonho diz que tem o Trambiqueiro e quer passar a perna em você";
          return true;
        }, panel);
        if (full) {
          const worst = await layoutProblems(ana.page);
          await picture(ana.page, `${panel}-cheio-${w}x${h}`);
          check(`${w}x${h}: cabe também no caso mais cheio (${panel === "action" ? "5 alvos" : "4 respostas"})`, worst.bad.length === 0, worst);
          // The table was filled by hand: start clean.
          await enter();
        } else await decide(ana.page);
      }
    }
    await ana.page.setViewport({ width: 360, height: 650 });
    await clickSel(ana.page, '[aria-label="Personagens"]');
    await sleep(300);
    await picture(ana.page, "personagens-360x650");
    check("no celular os personagens rolam só pra baixo", await ana.page.$eval(".cv-sheet", (e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth));

    const errors = people.flatMap((u) => u.errors.filter((e) => !/favicon|Failed to load resource|WebSocket/.test(e)).map((e) => [u.name, e.slice(0, 200)]));
    check("nenhum erro no console", errors.length === 0, errors.slice(0, 4));
    check("sem travessão nos textos da tela", !(await exists(ana.page, "body")) || !/[—–]/.test(await text(ana.page, ".cv-table")));
  } finally {
    await Promise.all(people.map((u) => u.close()));
  }
};

// "sinuca" suite: Sinuca (bola 8) THROUGH THE SCREEN with a real mouse, compared with what the server says. It covers:
//   • the page of the game, and a match against the bot from the break to the end panel, the history row and another match;
//   • two people: a shot by one ends on the same table on both screens (and on the server), nothing works out of turn, a pull
//     that goes back shoots nothing, the cue ball in hand (a bad place, then a good one), somebody watching, a reload while
//     the balls roll, the end and back to the room;
//   • 3 people can't start, 4 are two pairs that the host can change;
//   • the real screen sizes: nothing overflows, the cue ball and the force bar are on screen and can be grabbed.
// The room may run at real speed (no SINUCA_SPEED): the suite only waits for things to happen.
//   node e2e/run.cjs sinuca

const { BASE, suite, check, newUser, waitSel, clickSel, sleep, shot, peek, waitFor, rawPlayer } = require("../kit.cjs");

const VIEWPORTS = [[1536, 730], [1366, 633], [960, 945], [412, 780], [360, 650]];
const DESKTOP = { width: 1536, height: 730 };
const code = () => "S" + Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
const view = (room, name = "Olheiro") => peek(room, "sinuca", name);
const soft = (p) => p.then(() => true, () => false);
const phase = (page) => page.$eval("[data-kit-game]", (e) => e.getAttribute("data-phase")).catch(() => null);
const status = (page) => page.$eval("[data-kit-status]", (e) => e.textContent).catch(() => "");
const attr = (page, sel, name) => page.$eval(sel, (e, n) => e.getAttribute(n), name).catch(() => null);
const active = (page) => attr(page, "[data-sinuca-table]", "data-active").then((a) => a === "true");
const moving = (page) => attr(page, ".sinuca-layout", "data-moving").then((a) => a === "true");
/** Keeps every status line the screen shows while the balls roll, frame by frame: at any speed, none may tell the result. */
const recordLine = (page) =>
  page.evaluate(() => {
    const lines = (window.__rollingLines = new Set());
    const look = () => {
      if (document.querySelector(".sinuca-layout")?.getAttribute("data-moving") === "true") lines.add(document.querySelector("[data-kit-status]")?.textContent ?? "");
      requestAnimationFrame(look);
    };
    look();
  });
const press = (page, text) =>
  page.evaluate((t) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes(t) && !x.disabled);
    b?.click();
    return !!b;
  }, text);

// ── the table, in its own units (src/lib/sinuca/physics.ts and aim.ts) ──
const [W, H, R, EDGE] = [1000, 500, 14, 46];
const POCKETS = [[-6, -6], [500, -14], [1006, -6], [-6, 506], [500, 514], [1006, 506]];
/** A point of the table on the screen. */
async function onScreen(page, p) {
  const t = await page.$eval("[data-sinuca-table]", (e) => {
    const b = e.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, standing: e.getAttribute("data-standing") === "true" };
  });
  const [px, py, w] = t.standing ? [EDGE + p.y, EDGE + W - p.x, H + 2 * EDGE] : [EDGE + p.x, EDGE + p.y, W + 2 * EDGE];
  return { x: t.x + (px * t.w) / w, y: t.y + (py * t.w) / w };
}
/** The balls as this screen draws them. */
const drawn = (page) =>
  page.$$eval("[data-ball]", (els) =>
    els.map((e) => {
      const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(e.getAttribute("transform") || "");
      return e.style.display === "none" || !m ? null : { x: Number(m[1]), y: Number(m[2]) };
    })
  );
const sameTable = (a, b) => a.length === b.length && a.every((p, i) => (!p && !b[i]) || (p && b[i] && Math.hypot(p.x - b[i].x, p.y - b[i].y) < 0.05));

const len = (v) => Math.hypot(v.x, v.y);
const unit = (v) => ({ x: v.x / (len(v) || 1), y: v.y / (len(v) || 1) });
const clear = (table, a, b, skip) => {
  const way = { x: b.x - a.x, y: b.y - a.y };
  const [d, u] = [len(way), unit(way)];
  return table.every((p, i) => {
    if (!p || skip.includes(i)) return true;
    const along = Math.max(0, Math.min(d, (p.x - a.x) * u.x + (p.y - a.y) * u.y));
    return Math.hypot(p.x - a.x - u.x * along, p.y - a.y - u.y * along) > 2 * R;
  });
};
/** The easiest way to pocket one of these balls: where the cue ball goes, and (in hand) where to put it. */
function bestShot(table, balls, hand) {
  let best = null;
  for (const b of balls) {
    const ball = table[b];
    if (!ball) continue;
    for (const [k, [x, y]] of POCKETS.entries()) {
      const u = unit({ x: x - ball.x, y: y - ball.y });
      if (k % 3 === 1 && Math.abs(u.y) < 0.6) continue;
      const ghost = { x: ball.x - u.x * 2 * R, y: ball.y - u.y * 2 * R };
      const cues = hand ? [110, 170].map((d) => ({ x: Math.round(ball.x - u.x * d), y: Math.round(ball.y - u.y * d) })) : [table[0]];
      for (const cue of cues) {
        const inside = [cue, ghost].every((p) => p.x >= R && p.x <= W - R && p.y >= R && p.y <= H - R);
        if (!inside || (hand && !clear(table, cue, cue, [0]))) continue;
        const go = unit({ x: ghost.x - cue.x, y: ghost.y - cue.y });
        const cut = go.x * u.x + go.y * u.y;
        if (cut < 0.3 || !clear(table, cue, ghost, [0, b]) || !clear(table, ball, { x, y }, [0, b])) continue;
        const [d1, d2] = [Math.hypot(ghost.x - cue.x, ghost.y - cue.y), Math.hypot(x - ball.x, y - ball.y)];
        const score = cut / (d1 * d2);
        if (!best || score > best.score) best = { score, ball: b, cue: hand ? cue : null, go, from: cue, power: Math.min(0.75, 0.3 + (d1 + d2) / 2600 / cut) };
      }
    }
  }
  return best;
}

/** Points the cue with a tap: as far as the table goes in that direction, so a pixel means little. */
async function aimTo(u, cue, dir) {
  let far = 40;
  while (far < 1200) {
    const p = { x: cue.x + dir.x * (far + 10), y: cue.y + dir.y * (far + 10) };
    if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) break;
    far += 10;
  }
  const at = await onScreen(u.page, { x: cue.x + dir.x * far, y: cue.y + dir.y * far });
  await u.page.mouse.click(at.x, at.y);
  await sleep(80);
}
/** Pulls the force bar and lets go; `back` = goes back up first. */
async function pull(u, power, back = false) {
  const box = await u.page.$eval("[data-sinuca-power]", (e) => {
    const b = e.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + 8, full: Math.min(260, b.height * 0.8) };
  });
  await u.page.mouse.move(box.x, box.y);
  await u.page.mouse.down();
  await u.page.mouse.move(box.x, box.y + box.full * power, { steps: 5 });
  await sleep(60);
  const shown = Number(await attr(u.page, "[data-sinuca-power]", "data-sinuca-power"));
  if (back) await u.page.mouse.move(box.x, box.y, { steps: 3 });
  await u.page.mouse.up();
  return shown;
}
async function dragCue(u, from, to, release = true) {
  const [a, b] = [await onScreen(u.page, from), await onScreen(u.page, to)];
  await u.page.mouse.move(a.x, a.y);
  await u.page.mouse.down();
  await u.page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await u.page.mouse.move(b.x, b.y, { steps: 4 });
  await sleep(60);
  if (release) await u.page.mouse.up();
}
/** My turn, balls stopped; false = the match ended first. */
async function myTurn(u, ms = 60000) {
  let over = false;
  await waitFor(async () => {
    if (await finished(u.page)) return (over = true);
    return active(u.page);
  }, ms, `a vez de ${u.name}`);
  return !over;
}
const finished = async (page) => (await phase(page)) === "game_over" && !(await moving(page));

/** One shot through the screen: at one of `balls`, or just hard at something. Returns the view after it. */
async function takeShot(u, room, balls) {
  const v = await view(room);
  const no = v.shotNo;
  const inHand = v.hand === "anywhere";
  const plan = v.hand === "line" ? null : bestShot(v.table, balls(v), inHand);
  let cue = v.table[0];
  if (plan?.cue) {
    await dragCue(u, cue, plan.cue);
    cue = plan.cue;
    await sleep(60);
  }
  const target = plan ? plan.go : (() => {
    const b = balls(v).map((i) => v.table[i]).find(Boolean) ?? v.table.find((p, i) => p && i > 0);
    return unit({ x: b.x - cue.x, y: b.y - cue.y });
  })();
  await aimTo(u, cue, v.hand === "line" ? { x: 1, y: 0 } : target);
  await pull(u, v.hand === "line" ? 1 : plan ? plan.power : 0.6);
  await waitFor(async () => (await view(room)).shotNo > no, 8000, "a tacada chegar no servidor");
  return { before: v, after: await view(room), plan };
}
const groupOf = (b) => (b >= 1 && b <= 7 ? "solids" : b >= 9 ? "stripes" : null);
/** What the rules let this side hit. */
const legal = (side) => (v) => {
  const all = v.table.flatMap((p, i) => (p && i > 0 && i !== 8 ? [i] : []));
  if (!v.group) return all;
  const g = side === 0 ? v.group : v.group === "solids" ? "stripes" : "solids";
  const mine = all.filter((b) => groupOf(b) === g);
  return mine.length ? mine : [8];
};
const theEight = () => [8];

/** A finger instead of the mouse: down, along the way, and up. */
async function finger(page, from, to, back = false) {
  const cdp = await page.target().createCDPSession();
  const touch = (type, p) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const steps = async (a, b) => {
    for (let i = 1; i <= 8; i++) await touch("touchMove", { x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 });
  };
  await touch("touchStart", from);
  await steps(from, to);
  await sleep(80);
  const shown = Number(await attr(page, "[data-sinuca-power]", "data-sinuca-power"));
  if (back) await steps(to, from);
  await touch("touchEnd");
  await sleep(100);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await cdp.detach();
  return shown;
}

async function layoutProblems(page) {
  return page.evaluate(() => {
    const bad = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) bad.push("transborda pro lado");
    for (const sel of ["[data-sinuca-table]", "[data-sinuca-power]", '[data-sinuca-card="0"]', '[data-sinuca-card="1"]', ".sinuca-nudge"]) {
      const e = document.querySelector(sel);
      if (!e) {
        bad.push(`${sel} não existe`);
        continue;
      }
      const r = e.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) bad.push(`${sel} fora da tela (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
      if (e.scrollWidth > e.clientWidth + 1 && sel.includes("card")) bad.push(`${sel} com conteúdo cortado`);
    }
    const hits = (sel) => {
      const e = document.querySelector(sel);
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!top || !(e === top || e.contains(top))) bad.push(`${sel} coberto por ${top && top.outerHTML.slice(0, 80)}`);
    };
    hits("[data-sinuca-power]");
    hits('[data-ball="0"]');
    const table = document.querySelector("[data-sinuca-table]").getBoundingClientRect();
    const space = document.querySelector(".kit-stage").getBoundingClientRect();
    if (Math.max(table.height / space.height, table.width / space.width) < 0.6) bad.push(`mesa pequena demais (${Math.round(table.width)}x${Math.round(table.height)})`);
    return bad;
  });
}

module.exports = async function sinucaSuite({ stack }) {
  const people = [];
  const raws = [];
  const enter = async (name) => {
    const u = await newUser(null, name, { viewport: DESKTOP });
    people.push(u);
    return u;
  };
  const historyOf = (room) => stack.mock.history.find((h) => h.room_id === `SINUCA:${room}`);
  try {
    const [ana, bia] = await Promise.all([enter("Ana"), enter("Bia")]);

    suite("Sinuca: a página e o bot");
    await bia.page.goto(`${BASE}/lobby`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitSel(bia.page, 'a[href="/lobby/sinuca"]', 60000);
    await bia.page.$eval('a[href="/lobby/sinuca"]', (e) => e.scrollIntoView({ block: "center" }));
    await sleep(2600);
    await shot(bia.page, "sinuca-menu.png");
    await ana.page.goto(`${BASE}/lobby/sinuca`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitSel(ana.page, "[data-kit-playbots]", 60000);
    check("a página oferece 1 ou 3 bots", (await ana.page.$$eval("button[aria-pressed]", (els) => els.map((e) => e.textContent.trim()))).slice(0, 2).join() === "1,3");
    for (const [width, height] of [[360, 650], [1536, 730]]) {
      await ana.page.setViewport({ width, height });
      await sleep(400);
      check(`a página cabe em ${width}x${height}`, await ana.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await shot(ana.page, `sinuca-pagina-${width}x${height}.png`);
    }
    await press(ana.page, "Fácil");
    await clickSel(ana.page, "[data-kit-playbots]");
    await waitFor(async () => /\/sinuca\/\w{6}\?bots=1&level=easy/.test(ana.page.url()), 60000, "a sala contra o bot");
    const solo = /\/sinuca\/(\w+)/.exec(ana.page.url())[1];
    await waitSel(ana.page, "[data-sinuca-table]", 60000);
    check("a partida começa sozinha, com o triângulo montado", (await drawn(ana.page)).filter(Boolean).length === 16);
    check("título da partida", /Contra 1 bot · Fácil/.test(await ana.page.evaluate(() => document.body.innerText)));

    // Bia watches from now on.
    await bia.page.goto(`${BASE}/sinuca/${solo}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitSel(bia.page, "[data-kit-watching]", 30000);

    let shots = 0;
    let grouped = false;
    let agree = true;
    let watcherAgrees = true;
    const t0 = Date.now();
    while (await myTurn(ana, 90000)) {
      const v = await view(solo);
      const side = v.players.find((p) => p.name === "Ana").side;
      if (shots === 0) await shot(ana.page, "sinuca-abertura-1536x730.png");
      if (v.group && !grouped) {
        grouped = true;
        const mine = side === 0 ? v.group : v.group === "solids" ? "stripes" : "solids";
        const left = v.table.filter((p, i) => p && groupOf(i) === mine).length;
        const card = [await attr(ana.page, `[data-sinuca-card="${side}"]`, "data-group"), await attr(ana.page, `[data-sinuca-card="${side}"]`, "data-left")];
        check("com os grupos definidos, o meu cartão mostra o meu e quantas faltam", card[0] === mine && Number(card[1]) === left, { card, mine, left });
        for (const [width, height] of [[360, 650], [1536, 730]]) {
          await ana.page.setViewport({ width, height });
          await sleep(500);
          await shot(ana.page, `sinuca-grupos-${width}x${height}.png`);
        }
      }
      // Honest shots until the groups are known, then the 8 before its time: the match has to end somehow, and that is a rule too.
      if (shots === 0) await recordLine(ana.page);
      const r = await takeShot(ana, solo, shots < 3 || (!v.group && shots < 8) ? legal(side) : theEight);
      shots++;
      if (shots === 1) {
        await sleep(200);
        await shot(ana.page, "sinuca-saida-rolando.png");
        await waitFor(async () => !(await moving(ana.page)), 30000, "as bolas pararem");
        const lines = await ana.page.evaluate(() => [...window.__rollingLines]);
        check("durante a tacada a linha não conta o resultado", lines.length > 0 && lines.every((l) => /^(Lá vai|Tacada de )/.test(l)), lines);
      }
      await waitFor(async () => !(await moving(ana.page)) && !(await moving(bia.page)), 30000, "as bolas pararem");
      const now = await view(solo);
      // The bot may already have played again: only compare when nothing changed.
      if (now.shotNo === r.after.shotNo) {
        agree &&= sameTable(await drawn(ana.page), now.table);
        watcherAgrees &&= sameTable(await drawn(bia.page), now.table);
      }
      if (Date.now() - t0 > 150000) throw new Error("a partida contra o bot não acaba");
    }
    check(`joguei ${shots} tacadas contra o bot até o fim`, shots > 0);
    check("a mesa da tela é a do servidor depois de cada tacada minha", agree);
    check("quem assiste vê a mesma mesa", watcherAgrees);
    const over = await view(solo);
    check("acabou no servidor", over.phase === "game_over" && over.winnerSide !== null, over.phase);
    await waitFor(async () => /Jogar de novo/.test(await ana.page.evaluate(() => document.body.innerText)), 15000, "o painel do fim");
    await sleep(600);
    await shot(ana.page, "sinuca-fim.png");
    const won = over.winnerId === "Ana";
    check("o painel fala comigo", (await ana.page.evaluate(() => document.body.innerText)).includes(won ? "Você venceu!" : "venceu"));
    check("quem assiste vê o nome de quem ganhou", /venceu/.test(await bia.page.evaluate(() => document.body.innerText)));
    await waitFor(async () => !!historyOf(solo), 8000, "a linha do histórico");
    check("histórico com o vencedor e as bolas", historyOf(solo).winner_name === over.players.find((p) => p.id === over.winnerId).name && historyOf(solo).players_summary.length === 2, historyOf(solo));
    await press(ana.page, "Jogar de novo");
    check("jogar de novo monta outra mesa na hora", await soft(waitFor(async () => { const v = await view(solo); return v.gameNumber === 2 && v.phase === "playing"; }, 10000, "outra partida")));

    suite("Sinuca: duas pessoas");
    const room = code();
    await Promise.all([ana, bia].map((u) => u.page.goto("about:blank")));
    await ana.page.goto(`${BASE}/sinuca/${room}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitSel(ana.page, '[data-seat="Ana"]', 30000);
    await bia.page.goto(`${BASE}/sinuca/${room.toLowerCase()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitSel(ana.page, '[data-seat="Bia"]', 30000);
    const caio = rawPlayer(room, "sinuca", "Caio");
    raws.push(caio);
    await waitSel(ana.page, '[data-seat="Caio"]', 15000);
    check("com 3 a sala avisa que falta um", await soft(waitSel(ana.page, "[data-sinuca-odd]", 5000)));
    await clickSel(ana.page, "[data-kit-start]");
    await sleep(500);
    check("e não começa", (await view(room)).phase === "lobby");
    caio.send({ type: "leave" });
    await waitFor(async () => !(await ana.page.$('[data-seat="Caio"]')), 10000, "Caio sair");
    check("com 2, a sala diz quem joga contra quem", /você contra Bia/.test(await ana.page.$eval("[data-sinuca-sides]", (e) => e.textContent)));
    check("só o host começa", !(await bia.page.$("[data-kit-start]")));
    await clickSel(ana.page, "[data-kit-start]");
    await Promise.all([ana, bia].map((u) => waitSel(u.page, "[data-sinuca-table]", 20000)));
    check("nenhum aviso atrasado da sala aparece na partida", !/Com 3/.test(await status(ana.page)), await status(ana.page));
    const v0 = await view(room);
    const [me, rival] = v0.players[v0.turn].name === "Ana" ? [ana, bia] : [bia, ana];
    await waitFor(() => active(me.page), 10000, "a vez de quem abre");

    check("quem não está na vez não tem mira nem força", !(await active(rival.page)) && (await attr(rival.page, "[data-sinuca-power]", "aria-disabled")) === "true");
    await pull(rival, 0.8);
    await sleep(300);
    check("e puxar a barra não faz nada", (await view(room)).shotNo === v0.shotNo);
    const pulled = await pull(me, 0.7, true);
    await sleep(300);
    check("puxar e voltar até em cima desiste da tacada", pulled > 50 && (await view(room)).shotNo === v0.shotNo, pulled);

    // aiming: a tap points, a drag turns, the arrows adjust
    const cue0 = v0.table[0];
    await aimTo(me, cue0, unit({ x: 1, y: 0.3 }));
    const a1 = Number(await attr(me.page, "[data-sinuca-table]", "data-aim"));
    check("tocar na mesa aponta para lá", Math.abs(a1 - 16.7) < 0.6, a1);
    const [p1, p2] = [await onScreen(me.page, { x: 700, y: 250 }), await onScreen(me.page, { x: 700, y: 350 })];
    await me.page.mouse.move(p1.x, p1.y);
    await me.page.mouse.down();
    await me.page.mouse.move(p2.x, p2.y, { steps: 8 });
    await me.page.mouse.up();
    await sleep(80);
    const a2 = Number(await attr(me.page, "[data-sinuca-table]", "data-aim"));
    check("arrastar gira a mira pelo mesmo ângulo", Math.abs(a2 - a1 - (Math.atan2(100, 700 - cue0.x) * 180) / Math.PI) < 1, { a1, a2 });
    await me.page.keyboard.press("ArrowLeft");
    await sleep(80);
    const a3 = Number(await attr(me.page, "[data-sinuca-table]", "data-aim"));
    check("as setas do teclado ajustam de leve", a3 < a2 && a2 - a3 < 1.5, { a2, a3 });
    await me.page.click(".sinuca-nudge:last-child");
    await sleep(80);
    const a4 = Number(await attr(me.page, "[data-sinuca-table]", "data-aim"));
    check("e as setinhas ao lado, mais de leve ainda", a4 > a3 && a4 - a3 < 0.6, { a3, a4 });

    // the break: the cue ball may move, but only behind the line
    await dragCue(me, cue0, { x: 600, y: 200 });
    await sleep(100);
    const held = (await drawn(me.page))[0];
    check("na saída a branca fica atrás da linha", held.x <= 250 && Math.abs(held.y - 200) < 3, held);
    const broke = await takeShot(me, room, legal(0));
    check("a tacada saiu de onde eu pus a branca", Math.hypot(broke.after.replay.from[0].x - held.x, broke.after.replay.from[0].y - held.y) < 0.02, broke.after.replay.from[0]);
    check("as duas telas mostram as bolas rolando", await soft(waitFor(async () => (await moving(me.page)) && (await moving(rival.page)), 3000, "o filme")));
    // a reload while they roll: the final table, without the film
    await rival.page.reload({ waitUntil: "domcontentloaded" });
    await waitSel(rival.page, "[data-sinuca-table]", 30000);
    check("recarregar no meio mostra a mesa como ficou", await soft(waitFor(async () => sameTable(await drawn(rival.page), broke.after.table), 5000, "a mesa")));
    await waitFor(async () => !(await moving(me.page)), 20000, "parar");
    check("e as duas telas acabam na mesma mesa do servidor", sameTable(await drawn(me.page), (await view(room)).table) && sameTable(await drawn(rival.page), (await view(room)).table));

    // a foul on purpose: a weak shot that reaches nothing
    const turn1 = await view(room);
    const [now1, next1] = turn1.players[turn1.turn].name === me.name ? [me, rival] : [rival, me];
    await waitFor(() => active(now1.page), 15000, "a vez");
    await pull(now1, 0.05);
    const fouled = await waitFor(async () => { const v = await view(room); return v.shotNo > turn1.shotNo && v; }, 8000, "a tacada fraca");
    const after1 = fouled === true ? await view(room) : fouled;
    check("tacada fraca demais é falta e dá a branca na mão", after1.hand === "anywhere" && after1.events.some((e) => e.t === "foul"), after1.events);
    await waitFor(() => active(next1.page), 20000, "a vez do outro");
    check("a tela explica a falta e a branca na mão", /branca na mão/.test(await status(next1.page)) && /Falta/.test((await next1.page.$eval("[data-sinuca-banner]", (e) => e.textContent).catch(() => "")) || ""), await status(next1.page));
    await sleep(300);
    await shot(next1.page, "sinuca-falta.png");

    suite("Sinuca: tamanhos de tela");
    for (const [width, height] of VIEWPORTS) {
      await next1.page.setViewport({ width, height });
      await sleep(500);
      const bad = await layoutProblems(next1.page);
      check(`${width}x${height}: cabe tudo, e dá pra pegar a branca e a força`, bad.length === 0, bad);
      await shot(next1.page, `sinuca-${width}x${height}.png`);
    }
    // still on the smallest phone, standing up: the finger lands where the table says
    check("no celular a mesa fica em pé", (await attr(next1.page, "[data-sinuca-table]", "data-standing")) === "true");
    const v1 = await view(room);
    const other = v1.table.findIndex((p, i) => p && i > 0);
    await dragCue(next1, v1.table[0], v1.table[other], false);
    check("em cima de outra bola a branca não fica", (await next1.page.$('[data-sinuca-held="no"]')) !== null);
    await next1.page.mouse.up();
    const spot = [{ x: 500, y: 250 }, { x: 300, y: 120 }, { x: 420, y: 400 }, { x: 120, y: 250 }].find((p) => clear(v1.table, p, p, [0]));
    const from = (await drawn(next1.page))[0];
    await dragCue(next1, from, spot);
    await sleep(100);
    const put = (await drawn(next1.page))[0];
    check("arrastar a branca põe ela onde eu soltei (mesa em pé)", Math.hypot(put.x - spot.x, put.y - spot.y) < 6, { put, spot });
    await aimTo(next1, put, { x: 0, y: 1 });
    check("e a mira aponta certo (mesa em pé)", Math.abs(Number(await attr(next1.page, "[data-sinuca-table]", "data-aim")) - 90) < 1.5, await attr(next1.page, "[data-sinuca-table]", "data-aim"));
    // and with a finger: the page must not scroll or take the gesture away
    await finger(next1.page, await onScreen(next1.page, { x: put.x + 200, y: put.y }), await onScreen(next1.page, { x: put.x + 200, y: put.y + 100 }));
    const byFinger = Number(await attr(next1.page, "[data-sinuca-table]", "data-aim"));
    check("arrastar com o dedo gira a mira", Math.abs(byFinger - 90 - 26.6) < 2.5, byFinger);
    const bar = await next1.page.$eval("[data-sinuca-power]", (e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + 12 }; });
    const pulledBy = await finger(next1.page, bar, { x: bar.x, y: bar.y + 150 }, true);
    check("puxar a força com o dedo e voltar desiste", pulledBy > 40 && (await view(room)).shotNo === v1.shotNo && (await attr(next1.page, "[data-sinuca-power]", "data-sinuca-power")) === "0", pulledBy);
    await next1.page.setViewport(DESKTOP);
    await sleep(500);
    const again = (await drawn(next1.page))[0];
    check("mudar o tamanho da tela não perde o que eu preparei", Math.hypot(again.x - put.x, again.y - put.y) < 0.01);

    suite("Sinuca: o fim e a volta para a sala");
    const t1 = Date.now();
    for (let i = 0; i < 40 && (await view(room)).phase === "playing"; i++) {
      const v = await view(room);
      const u = v.players[v.turn].name === "Ana" ? ana : bia;
      if (!(await myTurn(u, 30000))) break;
      if ((await view(room)).phase !== "playing") break;
      await takeShot(u, room, theEight);
      if (Date.now() - t1 > 120000) throw new Error("ninguém consegue matar a 8");
    }
    const fin = await view(room);
    check("matar a 8 antes da hora acaba a partida e perde", fin.phase === "game_over" && /eight/.test(fin.events.at(-1).why) && fin.replay.p !== fin.winnerId, fin.events);
    await Promise.all([ana, bia].map((u) => waitFor(async () => /Voltar para a sala/.test(await u.page.evaluate(() => document.body.innerText)), 20000, "o painel do fim")));
    const [winner, loser] = fin.winnerId === "Ana" ? [ana, bia] : [bia, ana];
    check("quem ganhou vê que ganhou, e quem perdeu vê quem foi", /Você venceu!/.test(await winner.page.evaluate(() => document.body.innerText)) && (await loser.page.evaluate(() => document.body.innerText)).includes(`${winner.name} venceu`));
    await waitFor(async () => !!historyOf(room), 8000, "a linha do histórico");
    check("histórico da partida de dois", historyOf(room).winner_name === winner.name, historyOf(room));
    await press(ana.page, "Voltar para a sala");
    await Promise.all([ana, bia].map((u) => waitSel(u.page, '[data-kit-lobby="sinuca"]', 15000)));

    suite("Sinuca: duplas");
    const [duda, edu] = ["Duda", "Edu"].map((n) => rawPlayer(room, "sinuca", n));
    raws.push(duda, edu);
    await waitSel(ana.page, '[data-seat="Edu"]', 15000);
    const sides = () => ana.page.$eval("[data-sinuca-sides]", (e) => e.textContent);
    await waitFor(async () => / e /.test(await sides()), 5000, "as duplas");
    const s1 = await sides();
    await clickSel(ana.page, "[data-sinuca-swap]");
    await waitFor(async () => (await sides()) !== s1, 5000, "outras duplas");
    check("o host troca as duplas", true, s1);
    check("quem não é host não troca", !(await bia.page.$("[data-sinuca-swap]")));
    await sleep(300);
    await shot(ana.page, "sinuca-duplas-sala.png");
    await clickSel(ana.page, "[data-kit-start]");
    await waitSel(ana.page, "[data-sinuca-table]", 15000);
    const four = await view(room);
    check("quatro na mesa, um de cada lado por vez", four.players.map((p) => p.side).join("") === "0101");
    const mates = four.players.filter((p) => p.side === four.players.find((x) => x.name === "Ana").side).map((p) => (p.name === "Ana" ? "Você" : p.name));
    const mine = await ana.page.$eval("[data-sinuca-card]", (e) => e.textContent);
    check("o meu cartão tem a minha dupla", mates.every((n) => mine.includes(n)), { mine, mates });
    // whoever is first breaks (through the screen or not), and everybody sees it
    const opener = four.players[four.turn].name;
    if (opener === "Ana" || opener === "Bia") {
      const u = opener === "Ana" ? ana : bia;
      await myTurn(u, 15000);
      await takeShot(u, room, legal(0));
    } else (opener === "Duda" ? duda : edu).send({ type: "shot", no: four.shotNo, vx: 3300, vy: 10 });
    await waitFor(async () => (await view(room)).broken, 8000, "a saída");
    await waitFor(async () => !(await moving(ana.page)) && !(await moving(bia.page)), 25000, "parar");
    check("a saída em duplas acaba igual nas telas", sameTable(await drawn(ana.page), (await view(room)).table) && sameTable(await drawn(bia.page), (await view(room)).table));
    for (const [width, height] of [[1536, 730], [360, 650]]) {
      await ana.page.setViewport({ width, height });
      await sleep(500);
      const bad = await layoutProblems(ana.page);
      check(`duplas em ${width}x${height}: cabe tudo`, bad.length === 0, bad);
      await shot(ana.page, `sinuca-duplas-${width}x${height}.png`);
    }

    suite("Sinuca: sem erros na tela");
    for (const u of people) {
      const errors = u.errors.filter((e) => !/Failed to load resource|favicon|WebSocket|ERR_/.test(e));
      check(`nenhum erro de página com ${u.name}`, errors.length === 0, errors.slice(0, 3));
    }
  } catch (e) {
    for (const u of people) await shot(u.page, `sinuca-erro-${u.name}.png`).catch(() => {});
    throw e;
  } finally {
    raws.forEach((p) => p.ws.terminate());
    await Promise.all(people.map((u) => u.close()));
  }
};

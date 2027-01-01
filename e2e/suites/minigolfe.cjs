// "minigolfe" suite: Minigolfe played THROUGH THE SCREEN with real mouse drags, compared with what the server says. It covers:
//   • the page of the game (against bots, with the size of the course) and a whole 3 hole course against bots: every putt
//     arrives at the server as it was aimed, the ball stops on the screen where the server says, scorecard, end panel, history;
//   • two people putting at the same time: both screens and somebody watching agree with the server; giving up a putt, a putt
//     that is too short, no putt while the ball rolls, a reload in the middle of a putt, settings, rematch;
//   • 8 players at the real screen sizes: nothing overflows, my ball can be grabbed and the scorecard button clicked.
// To aim like a person who knows the course, it uses the robots' own head (lib/minigolfe/bot.ts), compiled on the spot.
// Works with the room at real speed and sped up (MINIGOLFE_SPEED).
//   node e2e/run.cjs minigolfe

const fs = require("fs");
const os = require("os");
const path = require("path");
const WebSocket = require("ws");
const { ROOT, BASE, PORTS, suite, check, newUser, waitSel, clickSel, sleep, shot, waitFor } = require("../kit.cjs");

const VIEWPORTS = [[1536, 730], [1366, 633], [960, 945], [412, 780], [360, 650]];
const DESKTOP = { width: 1536, height: 730 };
const code = () => "G" + Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
const soft = (p) => p.then(() => true, () => false);
const phase = (page) => page.$eval("[data-kit-game]", (e) => e.getAttribute("data-phase")).catch(() => null);
const status = (page) => page.$eval("[data-kit-status]", (e) => e.textContent).catch(() => "");
const realErrors = (u) => u.errors.filter((e) => !/favicon|Failed to load resource|WebSocket|ERR_|net::/.test(e));

/** The game's own code, for the aim. */
function loadLib() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "minigolfe-")), "lib.cjs");
  require("esbuild").buildSync({
    stdin: {
      contents: `export * from "./src/lib/minigolfe/holes"; export * from "./src/lib/minigolfe/fit"; export * from "./src/lib/minigolfe/bot"; export * from "./src/lib/minigolfe/physics";`,
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true, platform: "node", format: "cjs", outfile: out, alias: { "@": path.join(ROOT, "src") }, logLevel: "error",
  });
  return require(out);
}

/** Follows a room without sitting down (and without waking it): always the latest view, also after the room restarts. */
function follow(room, name = "Olheiro") {
  let ws;
  let over = false;
  const f = {
    view: null,
    close: () => {
      over = true;
      ws.close();
    },
  };
  const open = () => {
    ws = new WebSocket(`ws://localhost:${PORTS.party}/parties/minigolfe/${room}?token=user:${name}&playerId=${name}`);
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      if (m.type === "state") f.view = m.state;
    });
    ws.on("error", () => {});
    ws.on("close", () => !over && setTimeout(open, 300));
  };
  open();
  f.until = (fn, ms = 20000, what = "o servidor") => waitFor(() => f.view && fn(f.view), ms, what);
  f.player = (id) => f.view.players.find((p) => p.id === id);
  return f;
}

const ballAt = (page, id) =>
  page.$eval(`[data-golf-ball="${id}"]`, (e) => {
    const c = e.querySelector("circle:last-of-type").getBoundingClientRect();
    return { x: Number(e.dataset.x), y: Number(e.dataset.y), hidden: e.style.display === "none", left: c.x + c.width / 2, top: c.y + c.height / 2 };
  });
const near = (a, b, d = 0.6) => Math.abs(a.x - b.x) <= d && Math.abs(a.y - b.y) <= d;

module.exports = async ({ stack }) => {
  const lib = loadLib();
  const people = [];
  const user = async (name, viewport = DESKTOP) => {
    const u = await newUser(null, name, { viewport });
    people.push(u);
    return u;
  };

  /** The drag (in pixels) that sends the ball at this velocity: aimFrom, backwards. */
  async function dragFor(u, hole, v) {
    const g = await u.page.$eval("[data-golf-field]", (el) => {
      const paper = el.querySelector(".golf-paper").getBoundingClientRect();
      return { w: el.clientWidth, h: el.clientHeight, x: paper.x, y: paper.y, width: paper.width, height: paper.height };
    });
    const fit = lib.fitHole(hole.w, hole.h, g.w, g.h);
    const speed = Math.hypot(v.x, v.y);
    const slow = lib.MIN_SPEED + 15;
    const power = Math.pow(Math.max(0, (speed - slow) / (lib.MAX_SPEED - slow)), 1 / 1.25);
    const pull = lib.MIN_PULL + power * (lib.pullFor(fit) - lib.MIN_PULL);
    const dir = fit.turned ? { x: v.y / speed, y: -v.x / speed } : { x: v.x / speed, y: v.y / speed };
    return { dx: -dir.x * pull, dy: -dir.y * pull, center: { x: g.x + g.width / 2, y: g.y + g.height / 2 }, fit };
  }
  /** Presses at `from`, pulls and lets go. */
  async function drag(u, from, dx, dy, { release = true } = {}) {
    await u.page.mouse.move(from.x, from.y);
    await u.page.mouse.down();
    await u.page.mouse.move(from.x + dx / 2, from.y + dy / 2);
    await u.page.mouse.move(from.x + dx, from.y + dy);
    if (release) await u.page.mouse.up();
  }
  const canPutt = (u) => u.page.$eval("[data-golf-field]", (e) => e.hasAttribute("data-can-putt")).catch(() => false);
  /** One putt of mine with the head of a good robot. Returns what was aimed and what the server got. `together`: lets go only when it is resolved. */
  async function putt(u, f, { fromBall = false, soft: gentle = false, together = null } = {}) {
    const me = f.player(u.name);
    const hole = lib.holeOf(f.view.course[f.view.hole]);
    const no = me.roll?.no ?? 0;
    // `gentle`: towards the cup, but far from reaching it.
    const far = Math.hypot(hole.cup.x - me.ball.x, hole.cup.y - me.ball.y);
    const v = gentle ? { x: ((hole.cup.x - me.ball.x) / far) * 330, y: ((hole.cup.y - me.ball.y) / far) * 330 } : lib.choosePutt(hole, me.ball, 0, "hard", Math.random);
    const { dx, dy, center } = await dragFor(u, hole, v);
    const spot = fromBall ? await ballAt(u.page, u.name) : null;
    await drag(u, spot ? { x: spot.left, y: spot.top } : center, dx, dy, { release: !together });
    if (together) {
      await together();
      await u.page.mouse.up();
    }
    await f.until((s) => (s.players.find((p) => p.id === u.name).roll?.no ?? 0) > no, 6000, `a tacada de ${u.name} chegar`);
    return { v, roll: f.player(u.name).roll };
  }
  /** Plays until the hole is over for this person. */
  async function finishHole(u, f, each = async () => {}) {
    const { hole, gameNumber } = f.view;
    for (let i = 0; i < 9; i++) {
      await waitFor(async () => f.view.phase !== "playing" || f.view.hole !== hole || f.player(u.name).done || (await canPutt(u)), 30000, `${u.name} poder tacar`);
      if (f.view.phase !== "playing" || f.view.hole !== hole || f.view.gameNumber !== gameNumber || f.player(u.name).done) return;
      const r = await putt(u, f).catch((e) => {
        // The time can run out right at the drag; anything else is a failure.
        if (f.view.phase === "playing" && f.view.hole === hole) throw e;
      });
      if (r) await each(r);
    }
  }

  try {
    suite("Minigolfe: contra bots, 3 buracos na tela");
    const ana = await user("Ana");
    await ana.page.goto(`${BASE}/lobby/minigolfe`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await waitSel(ana.page, '[data-kit-page="minigolfe"]', 90000);
    const press = (page, text) => page.evaluate((t) => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === t && !x.disabled);
      b?.click();
      return !!b;
    }, text);
    await waitSel(ana.page, '[data-choice="Tamanho do campo"]');
    await press(ana.page, "2");
    await clickSel(ana.page, '[data-choice="Tamanho do campo"] [data-option="3"]');
    await sleep(200);
    await clickSel(ana.page, "[data-kit-playbots]");
    await waitSel(ana.page, "[data-golf-field]", 90000);
    const url = new URL(ana.page.url());
    check("a página leva bots, nível e buracos no link", url.searchParams.get("bots") === "2" && url.searchParams.get("holes") === "3" && url.searchParams.get("level") === "medium", url.search);
    const solo = url.pathname.split("/").pop();
    const f = follow(solo);
    await f.until((s) => s.phase === "playing");
    check("3 jogadores na mesma saída, 3 buracos", f.view.players.length === 3 && f.view.course.length === 3, f.view.course);
    await waitFor(() => canPutt(ana), 8000, "poder tacar");

    let aimed = true;
    let stopped = true;
    let counted = true;
    let putts = 0;
    let first = true;
    const cards = [];
    for (let hole = 0; hole < 3; hole++) {
      if (first) {
        // The first one grabs the ball itself.
        const r = await putt(ana, f, { fromBall: true });
        first = false;
        putts++;
        aimed = aimed && Math.hypot(r.v.x - r.roll.vx, r.v.y - r.roll.vy) < 40;
        await sleep(60);
        check("bola rolando: não dá pra tacar de novo", !(await canPutt(ana)) && /rolando/.test(await status(ana.page)), await status(ana.page));
      }
      await finishHole(ana, f, async ({ v, roll }) => {
        putts++;
        if (Math.hypot(v.x - roll.vx, v.y - roll.vy) >= 40) aimed = false;
        await f.until((s) => s.phase !== "playing" || !s.players.find((p) => p.id === "Ana").rolling, 14000, "a bola parar");
        if (f.view.phase !== "playing" || f.player("Ana").done) return;
        await waitFor(() => canPutt(ana), 4000, "a tela liberar a tacada");
        const [b, p] = [await ballAt(ana.page, "Ana"), f.player("Ana")];
        if (!near(b, p.ball)) stopped = false;
        const shown = await ana.page.$eval('[data-golf-player="Ana"]', (e) => Number(e.dataset.strokes));
        if (shown !== p.strokes && f.player("Ana").strokes === p.strokes) counted = false;
      });
      await f.until((s) => s.phase !== "playing" || s.hole > hole, 100000, "o buraco acabar");
      if (f.view.phase === "card") {
        const ok = await soft(waitSel(ana.page, `[data-golf-card="${hole + 1}"]`, 4000));
        if (ok) {
          const rows = await ana.page.$$eval("[data-golf-row]", (els) => els.map((e) => [e.dataset.golfRow, Number(e.dataset.total)]));
          const totals = Object.fromEntries(f.view.players.map((p) => [p.id, p.card.reduce((a, b) => a + b, 0)]));
          cards.push(rows.length === 3 && rows.every(([id, n]) => totals[id] === n) && rows.every(([, n], i) => i === 0 || rows[i - 1][1] <= n));
          if (hole === 0) await shot(ana.page, "minigolfe-cartao.png");
          await ana.page.$eval("[data-golf-ready]", (e) => e.click()).catch(() => {});
        }
        await f.until((s) => s.phase !== "card", 12000, "sair do cartão");
      }
    }
    check(`as ${putts} tacadas chegaram como foram miradas`, aimed);
    check("a bola parou na tela onde o servidor diz, todas as vezes", stopped);
    check("as tacadas na lista são as do servidor", counted);
    check("cartão entre os buracos com os totais do servidor, em ordem", cards.length >= 2 && cards.every(Boolean), cards);
    await f.until((s) => s.phase === "game_over", 20000);
    const again = await soft(waitFor(() => ana.page.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Jogar de novo"))), 10000, "o painel do fim"));
    await sleep(700);
    await shot(ana.page, "minigolfe-fim.png");
    check("painel do fim com 'Jogar de novo'", again && f.view.standings.length === 3);
    const row = () => stack.mock.history.find((h) => h.room_id === `MINIGOLFE:${solo}`);
    await soft(waitFor(row, 8000, "o histórico"));
    const st = f.view.standings;
    check("histórico: vencedor (ou Empate) e tacadas de cada um", !!row() && row().winner_name === (f.player(f.view.winnerId)?.name ?? "Empate") && JSON.stringify(row().players_summary.map((p) => p.score)) === JSON.stringify(st.map((s) => s.strokes)), row());
    await press(ana.page, "Jogar de novo");
    check("jogar de novo começa outra na hora, com o mesmo tamanho", await soft(f.until((s) => s.phase === "playing" && s.gameNumber === 2 && s.course.length === 3, 8000)));
    f.close();

    suite("Minigolfe: duas pessoas ao mesmo tempo, e alguém assistindo");
    const room = code();
    const bia = await user("Bia");
    const caio = await user("Caio", { width: 412, height: 780 });
    await ana.page.goto(`${BASE}/minigolfe/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, '[data-seat="Ana"]', 60000);
    await bia.page.goto(`${BASE}/minigolfe/${room.toLowerCase()}`, { waitUntil: "domcontentloaded" });
    await waitSel(ana.page, '[data-seat="Bia"]', 60000);
    const g = follow(room);
    check("só o host muda o tamanho do campo", (await bia.page.$$('[data-choice="Tamanho do campo"] button:not([disabled])')).length === 0);
    await clickSel(ana.page, '[data-choice="Tamanho do campo"] [data-option="3"]');
    check("a escolha aparece pra todo mundo", await soft(waitSel(bia.page, '[data-choice="Tamanho do campo"] [data-option="3"]', 6000)));
    await clickSel(ana.page, "[data-kit-start]");
    await Promise.all([ana, bia].map((u) => waitSel(u.page, "[data-golf-field][data-can-putt]", 20000)));
    await caio.page.goto(`${BASE}/minigolfe/${room}`, { waitUntil: "domcontentloaded" });
    await waitSel(caio.page, "[data-golf-field]", 60000);

    // Changing one's mind: nothing reaches the server.
    const tee = await ballAt(ana.page, "Ana");
    const at = { x: tee.left, y: tee.top };
    await drag(ana, at, 90, 40, { release: false });
    check("puxando: mostra a força e como desistir", (await ana.page.$("[data-golf-power]")) !== null && /desistir/.test(await status(ana.page)), await status(ana.page));
    await shot(ana.page, "minigolfe-mira.png");
    await ana.page.mouse.move(at.x + 3, at.y + 2);
    await ana.page.mouse.up();
    await drag(ana, at, 90, 40, { release: false });
    await ana.page.keyboard.press("Escape");
    await ana.page.mouse.up();
    await drag(ana, at, 6, 0);
    await sleep(300);
    check("voltar ao começo, Esc ou puxar pouquinho não gasta tacada", g.player("Ana").strokes === 0 && (await canPutt(ana)));

    // Both pull, and only when both are ready both let go.
    let waiting = 2;
    let go;
    const both = new Promise((resolve) => (go = resolve));
    const together = () => (--waiting === 0 ? go() : null, both);
    const [ra, rb] = await Promise.all([putt(ana, g, { soft: true, together }), putt(bia, g, { together })]);
    check("as duas tacam ao mesmo tempo", !!ra.roll && !!rb.roll && ra.roll.at < rb.roll.at + rb.roll.ms && rb.roll.at < ra.roll.at + ra.roll.ms, [ra.roll.at, rb.roll.at]);
    await g.until((s) => s.players.every((p) => !p.rolling), 14000, "as bolas pararem");
    await sleep(400);
    const agree = async (pages) => {
      const bad = [];
      for (const u of pages) {
        for (const p of g.view.players) {
          const b = await ballAt(u.page, p.id);
          if (p.done ? !b.hidden : !near(b, p.ball)) bad.push([u.name, p.id, b.x, b.y, p.ball, p.done]);
        }
      }
      return bad;
    };
    const bad = await agree([ana, bia, caio]);
    check("as duas bolas estão no mesmo lugar nas três telas e no servidor", bad.length === 0, bad);
    check("quem assiste vê tudo, no celular o campo fica em pé, e não taca", (await caio.page.$("[data-kit-watching]")) !== null && (await caio.page.$("[data-golf-field][data-turned]")) !== null && !(await canPutt(caio)));
    await shot(caio.page, "minigolfe-assistindo.png");

    // A reload with the ball on its way.
    {
      await waitFor(() => canPutt(ana), 5000, "Ana poder tacar");
      const { roll } = await putt(ana, g, { soft: true });
      const strokes = g.player("Ana").strokes;
      await ana.page.reload({ waitUntil: "domcontentloaded" });
      await waitSel(ana.page, '[data-golf-ball="Ana"]', 60000);
      await g.until((s) => !s.players.find((p) => p.id === "Ana").rolling, 14000);
      await sleep(400);
      const now = g.player("Ana");
      const b = await ballAt(ana.page, "Ana");
      check("recarregar no meio da tacada: a bola chega ao mesmo lugar e a tacada conta uma vez", near(b, now.ball) && near(b, roll.end) && strokes === 2 && now.strokes === 2, { b, now: now.ball, strokes });
    }
    for (let hole = g.view.hole; hole < 3 && g.view.phase !== "game_over"; hole++) {
      await Promise.all([finishHole(ana, g), finishHole(bia, g)]);
      await g.until((s) => s.phase !== "playing" || s.hole > hole, 100000, "o buraco acabar");
      if (g.view.phase === "card") {
        await Promise.all([ana, bia].map((u) => soft(waitSel(u.page, "[data-golf-ready]", 3000)).then(() => u.page.$eval("[data-golf-ready]", (e) => e.click()).catch(() => {}))));
        await g.until((s) => s.phase !== "card", 12000, "sair do cartão");
      }
      if (hole < 2) await Promise.all([ana, bia].map((u) => waitFor(() => canPutt(u), 8000, "o próximo buraco")));
    }
    check("as duas chegam ao fim do campo", await soft(g.until((s) => s.phase === "game_over", 15000)));
    const row2 = () => stack.mock.history.find((h) => h.room_id === `MINIGOLFE:${room}`);
    await soft(waitFor(row2, 8000, "o histórico"));
    check("histórico das duas", !!row2() && row2().players_summary.length === 2, row2());
    await soft(waitFor(() => press(bia.page, "Voltar para a sala"), 8000, "voltar pra sala"));
    check("revanche: todo mundo de volta à sala, com o mesmo tamanho", await soft(g.until((s) => s.phase === "lobby" && s.holes === 3 && s.players.length >= 2, 8000)));
    g.close();
    await bia.close();

    suite("Minigolfe: 8 jogadores em todas as telas");
    const big = code();
    await caio.page.goto(`${BASE}/minigolfe/${big}?bots=7&level=easy&holes=3`, { waitUntil: "domcontentloaded" });
    await waitSel(caio.page, "[data-golf-field][data-can-putt]", 60000);
    const h = follow(big);
    await h.until((s) => s.phase === "playing");
    const measure = (sel) =>
      caio.page.evaluate((s) => {
        const out = [];
        const W = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth > W + 1) out.push(`a página passa ${document.documentElement.scrollWidth - W}px`);
        const inside = (el, name) => {
          const r = el.getBoundingClientRect();
          if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${name} fora da tela ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
          return r;
        };
        inside(document.querySelector(".golf-paper"), "campo");
        document.querySelectorAll("[data-golf-player]").forEach((e) => inside(e, e.dataset.golfPlayer));
        const paper = document.querySelector(".golf-paper").getBoundingClientRect();
        document.querySelectorAll("[data-golf-player]").forEach((e) => {
          const r = e.getBoundingClientRect();
          if (r.right > paper.left + 1 && r.left < paper.right - 1 && r.bottom > paper.top + 1 && r.top < paper.bottom - 1) out.push(`${e.dataset.golfPlayer} em cima do campo`);
        });
        const el = document.querySelector(s);
        if (!el) return [...out, `sem ${s}`];
        const r = inside(el, s);
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const ok = s.includes("ball") ? hit?.closest("[data-golf-field]") : hit?.closest(s);
        if (!ok) out.push(`${s} coberto por ${hit?.className?.baseVal ?? hit?.className ?? hit}`);
        return out;
      }, sel);
    for (const [width, height] of VIEWPORTS) {
      await caio.page.setViewport({ width, height });
      await sleep(350);
      const out = await measure('[data-golf-ball="Caio"]');
      await shot(caio.page, `minigolfe-${width}x${height}.png`);
      check(`${width}x${height}: tudo cabe e a minha bola dá pra pegar`, out.length === 0, out);
    }
    // One putt with the hole standing up, on the phone.
    if (h.view.phase === "playing" && !h.player("Caio").done) {
      const { v, roll } = await putt(caio, h);
      check("no celular, com o campo em pé, a tacada sai pro lado certo", Math.hypot(v.x - roll.vx, v.y - roll.vy) < 45, [v, roll.vx, roll.vy]);
      const [b] = [await ballAt(caio.page, "Caio")];
      check("e a bola está no campo", b.hidden || b.x > 0);
    }
    for (const [i, [width, height]] of [[360, 650], [1366, 633], [412, 780]].entries()) {
      await finishHole(caio, h);
      await h.until((s) => s.phase !== "playing", 100000, "o buraco acabar");
      await caio.page.setViewport({ width, height });
      await soft(waitSel(caio.page, `[data-golf-card="${i + 1}"]`, 3000));
      await sleep(400);
      if (h.view.phase === "card") {
        const out = await measure("[data-golf-ready]");
        await shot(caio.page, `minigolfe-cartao-${width}x${height}.png`);
        check(`${width}x${height}: o cartão com 8 jogadores cabe e o botão funciona`, out.length === 0, out);
        await caio.page.click("[data-golf-ready]").catch(() => {});
      } else check(`${width}x${height}: deu tempo de ver o cartão`, false);
      await h.until((s) => s.phase !== "card", 12000, "sair do cartão");
      if (i < 2) await waitFor(() => canPutt(caio), 8000, "o próximo buraco");
    }
    await sleep(900);
    await shot(caio.page, "minigolfe-fim-celular.png");
    check("fim com 8 jogadores no celular: dá pra chegar ao botão", await caio.page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Jogar de novo"));
      b?.scrollIntoView({ block: "center" });
      const r = b?.getBoundingClientRect();
      return !!r && r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("button") === b;
    }));
    h.close();

    for (const u of people) check(`nenhum erro de página com ${u.name}`, realErrors(u).length === 0, realErrors(u).slice(0, 3));
  } finally {
    await Promise.all(people.map((u) => u.close().catch(() => {})));
  }
};

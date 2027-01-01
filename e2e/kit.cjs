// End-to-end (E2E) test kit: brings up the WHOLE stack the way it runs in production, only without
// real credentials:
//   • a fake Supabase (:4010) that recognizes the token "user:<name>" (login) and stores the history;
//   • the real room server (`wrangler dev`, :1999) pointed at the fake Supabase, with the
//     bots/animations sped up (MONOPOLY_SPEED / BANCO_SPEED / DOMINO_SPEED / ADEDONHA_SPEED / CARA_SPEED);
//   • the real Next (`next dev`, :3000) talking to both;
//   • real browsers (Puppeteer + system Chrome), one anonymous context per person, each one
//     already "logged in" with a fake session in localStorage.
// Nobody types a password: the fake session is a JSON with access_token "user:<name>".
//
// Usage: `node e2e/run.cjs <suites>` (see e2e/README.md). This file only has the pieces.

const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execSync } = require("node:child_process");
const { createHmac } = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");

const ROOT = path.resolve(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORTS = { next: 3000, party: 1999, supabase: 4010 };
const BASE = `http://localhost:${PORTS.next}`;
const SUPABASE_URL = `http://localhost:${PORTS.supabase}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The room servers write match_history with the project's secret key (party/supabaseAdmin.ts): the fake Supabase
// only accepts history inserts carrying this one, like the real locked-down database.
const SERVICE_KEY = "sb_secret_e2e";
// The site gate password the test Next runs with, and the signed cookie it hands out (src/lib/gate.ts).
const GATE_PASSWORD = "e2e-gate";
const GATE_COOKIE_VALUE = createHmac("sha256", GATE_PASSWORD).update("fodinha-gate-v1").digest("hex");

// ── test results ────────────────────────────────────────────────────────────
const results = { pass: 0, fail: 0, failures: [] };
// With several suites at the same time (LANES, see run.cjs) each one keeps its own section name and its own lines, which
// are printed together when it ends.
const lane = new AsyncLocalStorage();
const alone = { suite: "", lines: null };
const here = () => lane.getStore() || alone;
function say(line) {
  const { lines } = here();
  if (lines) lines.push(line);
  else console.log(line);
}
/** Runs a suite with its output held back until it finishes. */
function buffered(fn) {
  const store = { suite: "", lines: [] };
  return lane.run(store, fn).finally(() => console.log(store.lines.join("\n")));
}
function suite(name) {
  here().suite = name;
  say(`\n━━ ${name}`);
}
function check(name, cond, detail) {
  if (cond) {
    results.pass++;
    say(`  ✓ ${name}`);
  } else {
    results.fail++;
    results.failures.push(`[${here().suite}] ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
    say(`  ✗ ${name}${detail !== undefined ? `\n      ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  }
  return !!cond;
}
function summary() {
  console.log(`\n══ ${results.pass} ok, ${results.fail} falhas`);
  for (const f of results.failures) console.log(`  ✗ ${f}`);
  return results.fail === 0;
}

// ── fake Supabase ───────────────────────────────────────────────────────────
function startMockSupabase() {
  const history = [];
  // What the locked-down database refused: history inserts without the server key, any touch of the rooms table.
  const security = { historyRejected: [], roomsHits: [] };
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
  };
  const server = http.createServer((req, res) => {
    const send = (code, body, extra = {}) => {
      res.writeHead(code, { "content-type": "application/json", ...cors, ...extra });
      res.end(typeof body === "string" ? body : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return send(204, "");
    const url = new URL(req.url, SUPABASE_URL);
    if (url.pathname === "/auth/v1/health") return send(200, { ok: true });
    if (url.pathname === "/auth/v1/user") {
      const m = /^Bearer user:(.+)$/.exec(req.headers.authorization || "");
      if (!m) return send(401, { error: "invalid" });
      return send(200, { id: `id-${m[1]}`, user_metadata: { username: m[1] } });
    }
    if (url.pathname.startsWith("/rest/v1/rooms")) {
      security.roomsHits.push(`${req.method} ${url.pathname}${url.search}`);
      return send(401, { code: "42501", message: "permission denied for table rooms" });
    }
    if (url.pathname.startsWith("/rest/v1/match_history")) {
      if (req.method === "POST" && req.headers.apikey !== SERVICE_KEY) {
        security.historyRejected.push(req.headers.apikey || "(no key)");
        return send(401, { code: "42501", message: "permission denied for table match_history" });
      }
      if (req.method === "POST") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          try {
            history.push(JSON.parse(body));
          } catch {}
          send(201, "");
        });
        return;
      }
      return send(200, history.map((h, i) => ({ id: String(i), created_at: new Date().toISOString(), ...h })));
    }
    if (url.pathname.startsWith("/rest/v1/")) return send(200, []);
    return send(404, {});
  });
  return new Promise((resolve) => server.listen(PORTS.supabase, () => resolve({ server, history, security, close: () => server.close() })));
}

// ── processes ───────────────────────────────────────────────────────────────
const children = [];
function run(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { cwd: ROOT, shell: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...opts.env }, windowsHide: true });
  children.push(child);
  const log = [];
  const onData = (d) => {
    const s = d.toString();
    log.push(s);
    if (log.length > 400) log.shift();
    if (opts.echo) process.stdout.write(s);
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  return { child, log, text: () => log.join("") };
}
async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if (await fn()) return true;
    } catch {}
    await sleep(250);
  }
  throw new Error(`timeout esperando ${what}`);
}
function killTree(child) {
  try {
    if (process.platform === "win32") execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: "ignore" });
    else child.kill("SIGKILL");
  } catch {}
}
function killPorts(ports = Object.values(PORTS)) {
  if (process.platform !== "win32") return;
  for (const port of ports) {
    try {
      const out = execSync(`netstat -ano | findstr :${port}`, { encoding: "utf8" });
      for (const line of out.split(/\r?\n/)) {
        const m = /LISTENING\s+(\d+)/.exec(line);
        if (m && m[1] !== "0") execSync(`taskkill /PID ${m[1]} /T /F`, { stdio: "ignore" });
      }
    } catch {}
  }
}

/**
 * Brings everything up. `speed` divides the bots'/animations' waits on the server. `next: false` doesn't bring up Next
 * (suites that only talk to the game server).
 */
async function startStack({ speed = 8, next = true, persist } = {}) {
  killPorts();
  const mock = await startMockSupabase();
  const persistDir = persist || fs.mkdtempSync(path.join(os.tmpdir(), "fodinha-e2e-"));
  // the wrangler room state survives between runs: ALWAYS start from scratch
  fs.rmSync(persistDir, { recursive: true, force: true });
  const party = run("npx", [
    "wrangler", "dev", "--port", String(PORTS.party), "--persist-to", `"${persistDir}"`,
    "--var", `SUPABASE_URL:${SUPABASE_URL}`, "--var", "SUPABASE_ANON_KEY:test", "--var", `SUPABASE_SERVICE_ROLE_KEY:${SERVICE_KEY}`,
    "--var", `MONOPOLY_SPEED:${speed}`, "--var", `BANCO_SPEED:${speed}`,
    "--var", `DOMINO_SPEED:${speed}`, "--var", `ADEDONHA_SPEED:${speed}`,
    // Capped at 4: the Cara a Cara round end overlay (12 s) must stay up long enough for the suite to read it.
    "--var", `CARA_SPEED:${Math.min(speed, 4)}`,
    ...["RABISCO", "CONCHAVO", "MEMORIA", "DAMAS", "MINAS", "VINTEUM", "BOTAO", "SINUCA", "MINIGOLFE", "TRIVIA"].flatMap((g) => ["--var", `${g}_SPEED:${Math.min(speed, 4)}`]),
  ], { env: { WRANGLER_SEND_METRICS: "false", CI: "1" } });
  await waitFor(() => /Ready on/i.test(party.text()), 120000, "o wrangler (room servers)");

  let nextProc = null;
  if (next) {
    // Next's dev compiler sometimes fails to download a Google font (Nunito, src/app/layout.tsx) and caches the
    // failure: every page then answers 500 and the tests look like timeouts. The site's first page is checked,
    // and on that error Next restarts with a clean cache (up to 3 tries).
    for (let attempt = 1; ; attempt++) {
      // Next caches what it inlined from NEXT_PUBLIC_*: without clearing it, it uses the real Supabase
      fs.rmSync(path.join(ROOT, ".next"), { recursive: true, force: true });
      nextProc = run("npx", ["next", "dev", "-p", String(PORTS.next)], {
        env: {
          NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "test",
          NEXT_PUBLIC_PARTY_HOST: `localhost:${PORTS.party}`,
          NEXT_TELEMETRY_DISABLED: "1",
          // A known gate password (beats .env.local), so the tests can sign the gate cookie themselves.
          SITE_GATE_PASSWORD: GATE_PASSWORD,
          SITE_GATE_SECRET: "",
        },
      });
      await waitFor(() => /Ready in|✓ Ready|Local:/i.test(nextProc.text()), 180000, "o next dev");
      const res = await fetch(`${BASE}/gate`, { signal: AbortSignal.timeout(240000) }).catch(() => null);
      const body = res ? await res.text() : "";
      if (!(res && res.status === 500 && body.includes("font/google"))) break;
      if (attempt === 3) throw new Error("o next dev não conseguiu baixar a fonte do Google 3 vezes seguidas");
      console.log(`  (next dev: a fonte do Google falhou ao baixar; reiniciando, tentativa ${attempt + 1})`);
      killTree(nextProc.child);
      killPorts([PORTS.next]);
    }
    // compiles the routes on the first visit (otherwise the test's first navigation times out)
    for (const p of ["/gate", "/lobby", "/lobby/monopoly", "/lobby/banco", "/monopoly/WARM", "/banco/WARM", "/lobby/domino", "/domino/WARM", "/lobby/adedonha", "/adedonha/WARM", "/lobby/cara", "/cara/WARM", "/lobby/rabisco", "/rabisco/WARM", "/lobby/conchavo", "/conchavo/WARM", "/lobby/memoria", "/memoria/WARM", "/lobby/damas", "/damas/WARM", "/lobby/minas", "/minas/WARM", "/lobby/vinteum", "/vinteum/WARM", "/lobby/botao", "/botao/WARM", "/lobby/sinuca", "/sinuca/WARM", "/lobby/minigolfe", "/minigolfe/WARM", "/lobby/trivia", "/trivia/WARM"]) {
      try {
        await fetch(`${BASE}${p}`, { headers: { cookie: `fodinha_gate=${GATE_COOKIE_VALUE}` }, redirect: "manual" });
      } catch {}
    }
  }
  return {
    mock,
    party,
    next: nextProc,
    async stop() {
      for (const c of children) killTree(c);
      mock.close();
      killPorts();
      fs.rmSync(path.join(ROOT, ".next"), { recursive: true, force: true });
      fs.rmSync(persistDir, { recursive: true, force: true });
    },
  };
}

/**
 * Uses a stack that is already running (`node e2e/stack.cjs`) instead of starting one: several suites, from several
 * terminals, can share it. The history is read over HTTP and refreshed twice a second.
 */
async function attachStack() {
  const history = [];
  const refresh = async () => {
    const rows = await fetch(`${SUPABASE_URL}/rest/v1/match_history`).then((r) => r.json());
    history.splice(0, history.length, ...rows);
  };
  await waitFor(() => refresh().then(() => true), 5000, "a pilha de testes no ar (node e2e/stack.cjs)");
  const timer = setInterval(() => refresh().catch(() => {}), 500);
  return { mock: { history, security: { historyRejected: [], roomsHits: [] } }, async stop() { clearInterval(timer); } };
}

// ── browsers ────────────────────────────────────────────────────────────────
let puppeteer;
/** The profiles of this run (about 33 MB each): thrown away at the end, when Chrome no longer holds their files. */
const profiles = [];
process.on("exit", () => {
  for (const dir of profiles) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {}
  }
});
async function launchBrowser(extraArgs = []) {
  puppeteer = puppeteer || require("puppeteer");
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fodinha-chrome-"));
  profiles.push(userDataDir);
  return puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    userDataDir,
    // Several people = several tabs: without these flags Chrome "freezes" the animations of tabs that are not in front
    // (framer-motion waits for requestAnimationFrame) and the screen of whoever is not focused looks stuck.
    args: [
      "--no-sandbox", "--disable-gpu", "--autoplay-policy=no-user-gesture-required",
      "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
      "--disable-features=CalculateNativeWinOcclusion",
      // No way out to other sites: a game that needs one breaks here, not when that site is down.
      "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1",
      ...extraArgs,
    ],
    defaultViewport: { width: 1536, height: 730 },
  });
}

const sessionJson = (name) =>
  JSON.stringify({
    access_token: `user:${name}`,
    token_type: "bearer",
    expires_in: 86400,
    expires_at: Math.floor(Date.now() / 1000) + 86400,
    refresh_token: "x",
    user: { id: `id-${name}`, aud: "authenticated", role: "authenticated", email: `${name}@test.dev`, user_metadata: { username: name } },
  });

/** Every address on another site that a person's page asked for (address → section). run.cjs wants it empty at the end. */
const outside = new Map();
function watchOutside(page) {
  const { suite: where } = here();
  page.on("request", (r) => {
    const url = r.url();
    if (!/^(https?|wss?):/.test(url)) return;
    const { hostname, origin, pathname } = new URL(url);
    if (hostname !== "localhost" && hostname !== "127.0.0.1") outside.set(origin + pathname, where);
  });
}

/**
 * A logged-in person (fake session). Each person gets their OWN Chrome (their own window, clean profile): in a tab that is not
 * in front Chrome pauses requestAnimationFrame and the screen animations (framer-motion) freeze, which does not
 * happen with real people, each in their own window. `shared: true` uses an anonymous context of the given browser.
 * `token` swaps the access_token (e.g. to test a refused login).
 */
async function newUser(browser, name, { viewport, token, shared } = {}) {
  const own = shared ? null : await launchBrowser();
  const ctx = own ? null : await browser.createIncognitoBrowserContext();
  const page = own ? (await own.pages())[0] || (await own.newPage()) : await ctx.newPage();
  if (viewport) await page.setViewport(viewport);
  await page.setCookie({ name: "fodinha_gate", value: GATE_COOKIE_VALUE, url: BASE });
  const json = token ? sessionJson(name).replace(`user:${name}`, token) : sessionJson(name);
  await page.evaluateOnNewDocument((key, value) => {
    try {
      window.localStorage.setItem(key, value);
      window.localStorage.setItem("fodinha_sound", "off");
    } catch {}
  }, "sb-localhost-auth-token", json);
  const errors = [];
  watchOutside(page);
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return { name, ctx: ctx || own, page, errors, async close() { await (own ? own.close() : ctx.close()).catch(() => {}); } };
}

// ── game server: looking at the real state ──────────────────────────────────
/** Opens a raw websocket, reads the FIRST "state" (this person's view) and closes. Doesn't send `join`, so it takes no seat and doesn't wake the room. */
function peek(room, party, name, ms = 4000) {
  const WebSocket = require("ws");
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${PORTS.party}/parties/${party}/${room}?token=user:${name}&playerId=${name}`);
    const t = setTimeout(() => {
      try { ws.terminate(); } catch {}
      reject(new Error("peek: sem resposta"));
    }, ms);
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      if (m.type === "state") {
        clearTimeout(t);
        ws.close();
        resolve(m.state);
      }
    });
    ws.on("close", (code) => {
      clearTimeout(t);
      reject(new Error(`peek: fechou ${code}`));
    });
    ws.on("error", (e) => {
      clearTimeout(t);
      reject(e);
    });
  });
}

/** A "raw" player (no browser): connects, joins, keeps the latest view and lets you send messages. */
function rawPlayer(room, party, name) {
  const WebSocket = require("ws");
  const ws = new WebSocket(`ws://localhost:${PORTS.party}/parties/${party}/${room}?token=user:${name}&playerId=${name}`);
  const p = { name, ws, view: null, errors: [], messages: 0 };
  p.opened = new Promise((resolve, reject) => {
    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "join", name }));
      resolve();
    });
    ws.on("error", reject);
  });
  ws.on("message", (d) => {
    p.messages++;
    const m = JSON.parse(d.toString());
    if (m.type === "state") p.view = m.state;
    else if (m.type === "error") p.errors.push(m.error);
  });
  p.send = (m) => ws.send(JSON.stringify(m));
  p.close = () => ws.close();
  p.waitFor = (fn, ms = 15000, what = "condição") => waitFor(() => p.view && fn(p.view), ms, what);
  return p;
}

// ── pages ───────────────────────────────────────────────────────────────────
const text = (page, sel) => page.$eval(sel, (e) => e.textContent).catch(() => null);
const exists = async (page, sel) => !!(await page.$(sel));
async function waitSel(page, sel, ms = 20000) {
  await page.waitForSelector(sel, { timeout: ms });
}
async function clickSel(page, sel) {
  await page.waitForSelector(sel, { timeout: 8000 });
  await page.$eval(sel, (e) => e.scrollIntoView({ block: "center" })).catch(() => {});
  await page.click(sel);
}
/** Clicks via the DOM (doesn't depend on being visible/in front, useful for buttons under animation). */
async function domClick(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el || el.disabled) return false;
    el.click();
    return true;
  }, sel);
}

async function shot(page, file, opts = {}) {
  const dir = path.join(ROOT, "e2e", "out");
  fs.mkdirSync(dir, { recursive: true });
  const full = path.join(dir, file);
  await page.screenshot({ path: full, fullPage: !!opts.fullPage });
  return full;
}

module.exports = {
  outside,
  ROOT, BASE, PORTS, SUPABASE_URL, SERVICE_KEY, GATE_PASSWORD, GATE_COOKIE_VALUE, sleep, suite, check, say, buffered, summary, results,
  startStack, attachStack, launchBrowser, newUser, peek, rawPlayer, waitFor, waitSel, clickSel, domClick, text, exists, shot, sessionJson,
};

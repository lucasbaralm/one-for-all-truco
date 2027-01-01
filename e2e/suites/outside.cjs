// "outside" suite: opens the menu, the page of every game and a room of every game, with other sites out of reach
// (see launchBrowser in kit.cjs). Nothing may ask for a file elsewhere, and every picture and the font must open.

const fs = require("fs");
const path = require("path");
const { BASE, suite, check, newUser, sleep, outside } = require("../kit.cjs");

// The routes come from the folders, so a new game is covered without touching this file.
const APP = path.join(__dirname, "..", "..", "src", "app");
const games = fs.readdirSync(APP).filter((d) => fs.existsSync(path.join(APP, d, "[roomId]", "page.tsx")));
const lobbies = fs.readdirSync(path.join(APP, "lobby")).filter((d) => fs.existsSync(path.join(APP, "lobby", d, "page.tsx")));
const PEOPLE = 3;

module.exports = async function outsideSuite({ browser }) {
  suite("Nada de outros sites");
  const code = () => "F" + Math.random().toString(36).slice(2, 6).toUpperCase();
  const queue = ["/lobby", ...lobbies.map((g) => `/lobby/${g}`), ...games.map((g) => `/${g}/${code()}?bots=1&level=easy`)];
  const total = queue.length;
  check("21 jogos, cada um com a sua página e a sua sala", games.length === 21 && lobbies.length === 21, { games: games.length, lobbies: lobbies.length });
  const broken = [];
  const noFont = [];
  const silent = [];
  await Promise.all(
    Array.from({ length: PEOPLE }, async (_, i) => {
      const u = await newUser(browser, `Visita${i}`);
      for (let route = queue.shift(); route; route = queue.shift()) {
        try {
          await u.page.goto(`${BASE}${route}`, { waitUntil: "load", timeout: 90000 });
          await u.page.waitForSelector("button", { timeout: 30000 });
          await sleep(900);
          const r = await u.page.evaluate(async () => {
            const pictures = [...document.images].filter((img) => img.loading !== "lazy" || img.complete);
            await Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 5000))]);
            return {
              broken: pictures.filter((img) => img.complete && !img.naturalWidth).map((img) => img.src),
              font: [...document.fonts].some((f) => /^"?nunito"?$/i.test(f.family) && f.status === "loaded"),
            };
          });
          broken.push(...r.broken.map((src) => `${route}: ${src}`));
          if (!r.font) noFont.push(route);
        } catch (e) {
          silent.push(`${route}: ${String(e.message).slice(0, 80)}`);
        }
      }
      await u.close();
    })
  );
  check(`as ${total} telas abriram`, silent.length === 0, silent);
  check("nenhuma imagem quebrada", broken.length === 0, broken.slice(0, 5));
  check("a fonte do projeto abriu em todas", noFont.length === 0, noFont);
  check("nenhum pedido a outro site", outside.size === 0, [...outside].slice(0, 5));
};

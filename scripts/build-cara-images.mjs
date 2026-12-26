#!/usr/bin/env node
// Builds the Cara a Cara card pictures into public/cara/ so the game loads nothing from other sites.
//
//   node scripts/build-cara-images.mjs            # only what is missing
//   node scripts/build-cara-images.mjs --force    # everything again
//   node scripts/build-cara-images.mjs --only anime    (or pokemon, jojo, adventure, arcane, xmen)
//   node scripts/build-cara-images.mjs --force --ids at-finn,at-jake   # just these pictures again
//
// Pokémon: the official artwork of each of the 1025 species from the PokeAPI sprites repository on GitHub (the HOME
// render when there is no artwork), as a 192x192 WebP with transparency → public/cara/pokemon/<dex>.webp.
// Anime: the pictures listed in ANIME below, from each series' Fandom wiki. The wiki CDN only serves browsers, so they
// are loaded by a real Chrome (Puppeteer + the system Chrome, CHROME_PATH changes the path) from a local page, the same
// way the cards loaded them when they were hotlinked. Each one is cropped to the card's picture area (288x320,
// centered on its focus) and saved as WebP → public/cara/anime/<id>.webp.
// JoJo, Hora de Aventura, Arcane and X-Men: the same, from the lists in scripts/cara-sources/<deck>.json (id → the
// same entry as in ANIME) → public/cara/<deck>/<id>.webp. Those lists hold each character's main picture on its wiki
// (jojo.fandom.com, adventuretime.fandom.com, arcane.fandom.com, and marvel.fandom.com, mostly the animated
// X-Men universe Earth-92131), picked by hand.
// sharp comes with Next; Puppeteer is already used by the E2E suite.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "cara");
const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const IDS = args.includes("--ids") ? new Set(args[args.indexOf("--ids") + 1].split(",")) : null;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";

const POKEMON_COUNT = 1025;
const POKEMON_SIZE = 192;
const SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";

// The anime card's picture area is about 0.9 wide per 1 tall: pictures are cropped to that, so nothing is wasted.
const ANIME_W = 288;
const ANIME_H = 320;
const DEFAULT_FOCUS = [0.5, 0.12]; // top center: faces sit near the top of most pictures
// Transparent renders are trimmed to the character first (they often stand small in a wide empty canvas), then the
// crop starts almost at the top of the head.
const TRIMMED_FOCUS = [0.5, 0.03];

/**
 * id → [image path on static.wikia.nocookie.net, its cache key (cb), width to download (default 640; 1280 for wide
 * film stills, since the card keeps a narrow slice), focus ("x% y%", where to center the crop; default top center),
 * zoom (default 1: the largest crop of the card's shape; 2 keeps half of that, for a face in a full body picture)].
 * Width and focus may be null to keep their default.
 * To swap a picture: open the file on the wiki, copy its URL
 * (https://static.wikia.nocookie.net/<path>/revision/latest?cb=<cb>), edit the entry and rerun with --force.
 */
const ANIME = {
  "arcane-jinx": ["arcane/images/7/71/JinxS2End.png", "20250420160319"],
  "arcane-vi": ["arcane/images/c/ca/ViFinaleSitting.jpg", "20250315071641"],
  "arcane-caitlyn": ["arcane/images/4/49/CaitlynFinale.jpg", "20250315073154"],
  "arcane-jayce": ["arcane/images/f/f6/Astral_Jayce.png", "20250203233045"],
  "arcane-viktor": ["arcane/images/e/e2/AstralViktor.png", "20250323005235"],
  "arcane-ekko": ["arcane/images/5/5a/EkkoS2End.png", "20250420160534"],
  "arcane-silco": ["arcane/images/4/46/Silco2_Arcane_Render.png", "20240524011310"],
  "arcane-vander": ["arcane/images/5/5d/Vader_%28Human%29.png", "20241202111630"],
  "arcane-mel": ["arcane/images/a/ab/Mel_Noxus_Arcane_Season_2_Render.png", "20250322141047"],
  "arcane-heimerdinger": ["arcane/images/1/19/Heimer_Full.jpeg", "20250131022948"],
  "arcane-sevika": ["arcane/images/d/d7/Sevika_Arcane_Season_2_Renderpng.png", "20260215134459"],
  "arcane-ambessa": ["arcane/images/1/14/AmbessaS2ACT1-3.jpg", "20250315084814"],
  "csm-denji": ["chainsaw-man/images/b/b0/Denji_Reze_Arc_anime_design.png", "20250324010006"],
  "csm-power": ["chainsaw-man/images/a/ac/Power_anime_design_2.png", "20231006042039"],
  "csm-aki": ["chainsaw-man/images/c/cb/Aki_Reze_Arc_anime_design.png", "20250323073818"],
  "csm-makima": ["chainsaw-man/images/5/54/Makima_Reze_Arc_anime_design.png", "20250323073730"],
  "csm-pochita": ["chainsaw-man/images/5/54/Pochita_anime_design.png", "20220919121110"],
  "csm-himeno": ["chainsaw-man/images/9/91/Himeno_anime_design.png", "20220919121139"],
  "csm-kobeni": ["chainsaw-man/images/3/3c/Kobeni_Reze_Arc_anime_design.png", "20250323073910"],
  "csm-kishibe": ["chainsaw-man/images/3/32/Kishibe_anime_design.png", "20220919121203"],
  "csm-reze": ["chainsaw-man/images/8/8a/Reze_Reze_Arc_anime_design.png", "20250323073718"],
  "csm-angel": ["chainsaw-man/images/8/8a/Angel_Devil_Reze_Arc_anime_design.png", "20250323073923"],
  "csm-beam": ["chainsaw-man/images/f/fc/Beam_Reze_Arc_anime_design.png", "20250323073917"],
  "csm-asa": ["chainsaw-man/images/9/9b/Volume_20_%28Textless%29.png", "20250503033800"],
  "xmen-wolverine": ["marveldatabase/images/3/30/James_Howlett_%28Earth-92131%29_from_X-Men_%2797_Season_1_002.jpg", "20251115171437"],
  "xmen-cyclops": ["marveldatabase/images/f/f4/X-Men_%2797_Promotional_006.jpg", "20260909081159"],
  "xmen-jean": ["marveldatabase/images/1/16/X-Men_%2797_Promotional_004.jpg", "20260909084248"],
  "xmen-storm": ["marveldatabase/images/e/ea/Ororo_Munroe_%28Earth-92131%29_from_X-Men_%2797_Season_1_002.jpg", "20251115170450"],
  "xmen-rogue": ["marveldatabase/images/2/27/X-Men_%2797_Promotional_001.jpg", "20260909092325"],
  "xmen-gambit": ["marveldatabase/images/f/fb/Remy_LeBeau_%28Earth-92131%29_from_X-Men_%2797_Season_1_001.jpg", "20240222044201"],
  "xmen-beast": ["marveldatabase/images/6/68/Henry_McCoy_%28Earth-92131%29_from_X-Men_%2797_001.jpg", "20260909125131"],
  "xmen-jubilee": ["marveldatabase/images/e/e0/X-Men_%2797_Promotional_003.jpg", "20260909084350"],
  "xmen-magneto": ["marveldatabase/images/7/72/X-Men_%2797_Promotional_005.jpg", "20260909083305"],
  "xmen-xavier": ["marveldatabase/images/e/ea/Charles_Xavier_%28Earth-92131%29_from_X-Men_%2797_002.jpg", "20261210104853"],
  "xmen-nightcrawler": ["marveldatabase/images/c/c1/X-Men_%2797_Promotional_007.jpg", "20260908170232"],
  "xmen-morph": ["marveldatabase/images/e/ef/Morph_%28Earth-92131%29_from_X-Men_%2797_Season_1_002.jpg", "20251115170016"],
  "frieren-frieren": ["frieren/images/3/35/Frieren_anime_profile.png", "20230521074853"],
  "frieren-fern": ["frieren/images/3/3a/Fern_anime_profile.png", "20230807091524"],
  "frieren-stark": ["frieren/images/4/45/Stark_anime_profile.png", "20230807091552"],
  "frieren-himmel": ["frieren/images/9/92/Himmel_anime_profile.png", "20230714204210"],
  "frieren-heiter": ["frieren/images/f/f2/Heiter_anime_profile.png", "20230714205913"],
  "frieren-eisen": ["frieren/images/9/97/Eisen_anime_profile.png", "20230714205930"],
  "frieren-sein": ["frieren/images/8/8d/Sein_anime_profile.png", "20231128092945"],
  "frieren-ubel": ["frieren/images/9/97/%C3%9Cbel_anime_profile.png", "20240122054527"],
  "frieren-denken": ["frieren/images/1/16/Denken_anime_profile.png", "20240122054418"],
  "frieren-serie": ["frieren/images/6/6a/Serie_anime_profile.png", "20240201093453"],
  "frieren-aura": ["frieren/images/e/e3/Aura_anime_profile.png", "20231013174846"],
  "frieren-methode": ["frieren/images/2/20/Methode_anime_profile.png", "20240213200512"],
  "spider-miles": ["intothespiderverse/images/d/d1/MilesStare.jpg", "20250401050232", 1280],
  "spider-gwen": ["intothespiderverse/images/0/02/Gwen_Stacy_%28Earth-65%29_from_Spider-Man_Across_the_Spider-Verse_004.png", "20230818034627", 1280],
  "spider-peterb": ["intothespiderverse/images/4/41/Peterbparkeratsv.jpg", "20230918230747", 1280],
  "spider-miguel": ["intothespiderverse/images/b/bd/GH0khxnXkAABQR1.jpg", "20240318075815", 1280],
  "spider-hobie": ["intothespiderverse/images/4/48/Hobiebrown.jpg", "20231001044404", 1280],
  "spider-pavitr": ["intothespiderverse/images/4/43/Pavitr_Prabhakar.jpg", "20240616005027", 1280, "18% 40%"],
  "spider-peni": ["intothespiderverse/images/b/b0/Peni_Parker_and_SPdr_ITSV_render.png", "20230729004647"],
  "spider-noir": ["intothespiderverse/images/a/a3/SpiderManNoir-BeyondtheSpiderVerse.png", "20261207135912"],
  "spider-ham": ["intothespiderverse/images/c/c2/Spider-Ham_1.png", "20230510183249", 1280],
  "spider-jessica": ["intothespiderverse/images/9/9b/JessicDrewSmile.jpg", "20240616005724", 1280],
  "spider-spot": ["intothespiderverse/images/9/9b/Thespotfinallook.jpg", "20230917200127", 1280],
  "spider-prowler": ["intothespiderverse/images/2/2a/Aaron_Davis_%28E-1610%29_001.png", "20210612141105", 1280],
  "fc-fionna": ["adventuretimewithfinnandjake/images/3/33/Fionna_Unedited.png", "20251227025249"],
  "fc-cake": ["adventuretimewithfinnandjake/images/0/09/Cake_the_Cat_%28Prismo_the_Wishmaster%29.png", "20230927124446", 640, "0% 15%"],
  "fc-simon": ["adventuretimewithfinnandjake/images/3/3d/Young_Ice_King_without_crown.png", "20260116090049"],
  "fc-gary": ["adventuretimewithfinnandjake/images/4/47/Gary_Prince_render.png", "20230909085728"],
  "fc-marshall": ["adventuretimewithfinnandjake/images/8/89/Human_Marshall_Lee.png", "20230909064337"],
  "fc-scarab": ["adventuretimewithfinnandjake/images/f/f6/Scarab_Cutout.png", "20230908013548"],
  "fc-prismo": ["adventuretimewithfinnandjake/images/9/93/Prismo.png", "20130131131715", 1280, "0% 55%"],
  "fc-icequeen": ["adventuretimewithfinnandjake/images/f/f6/Ice_Queen_Human.png", "20230918134624"],
  "fc-betty": ["adventuretimewithfinnandjake/images/c/c9/BettyRender.png", "20141120020644"],
  "fc-huntress": ["adventuretimewithfinnandjake/images/6/6f/Huntress.png", "20251204190958"],
  "fc-flameprince": ["adventuretimewithfinnandjake/images/7/74/Dj_flame.png", "20230929222343"],
  "fc-winterking": ["adventuretimewithfinnandjake/images/d/d0/Winter_King_with_Crown.png", "20231207000726"],
  "jojo-jonathan": ["jjba/images/f/fd/Jonathan_Joestar_Menacing.png", "20230206214104"],
  "jojo-joseph": ["jjba/images/f/fc/Joseph_Infobox.jpg", "20190628200225"],
  "jojo-jotaro": ["jjba/images/0/01/JotaroProfile.png", "20191125014406"],
  "jojo-josuke": ["jjba/images/2/28/JOsuke4_infobox_manga.jpg", "20200520183708"],
  "jojo-giorno": ["jjba/images/c/c3/Screen_Shot_2020-01-10_at_9.23.23_am.png", "20230528225838"],
  "jojo-jolyne": ["jjba/images/3/3e/Jolyne_infobox_manga.jpg", "20181124040209"],
  "jojo-johnny": ["jjba/images/d/d9/Johnny_Joestar_Part_7.jpg", "20181104035833"],
  "jojo-gappy": ["jjba/images/3/3a/Josuke_JJL_Infobox_Manga.png", "20231225183650"],
  "jojo-jodio": ["jjba/images/0/08/Jodio_Joestar_Manga.png", "20240620164812"],
  "jojo-kakyoin": ["jjba/images/5/50/Kakyoin01.jpg", "20140914113930"],
  "jojo-polnareff": ["jjba/images/7/78/Polnareff_manga_profile.png", "20191217153714"],
  "jojo-bucciarati": ["jjba/images/a/ac/Screen_Shot_2020-01-10_at_8.36.26_am.png", "20200110083656"],
  "jojo-gyro": ["jjba/images/d/df/GyroP.png", "20180906002754"],
  "jojo-okuyasu": ["jjba/images/4/44/Okuyasu_Manga.jpg", "20191224161329"],
};

const exists = (f) => fs.existsSync(f) && fs.statSync(f).size > 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBuffer(url, tries = 3) {
  for (let i = 1; ; i++) {
    const res = await fetch(url).catch((e) => ({ ok: false, status: String(e) }));
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (res.status === 404 || i >= tries) return null;
    await sleep(500 * i);
  }
}

async function pokemon() {
  const dir = path.join(OUT, "pokemon");
  fs.mkdirSync(dir, { recursive: true });
  const todo = [];
  for (let dex = 1; dex <= POKEMON_COUNT; dex++) if (FORCE || !exists(path.join(dir, `${dex}.webp`))) todo.push(dex);
  console.log(`Pokémon: ${todo.length} to build`);
  const fallbacks = [];
  const failed = [];
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const dex = todo[next++];
      let buf = await fetchBuffer(`${SPRITES}/other/official-artwork/${dex}.png`);
      if (!buf) {
        buf = await fetchBuffer(`${SPRITES}/other/home/${dex}.png`);
        if (buf) fallbacks.push(dex);
      }
      if (!buf) {
        failed.push(dex);
        continue;
      }
      await sharp(buf)
        .trim({ threshold: 1 }) // the artwork has wide empty margins: trimming them makes the Pokémon bigger on the card
        .resize(POKEMON_SIZE, POKEMON_SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 80, alphaQuality: 90, effort: 6 })
        .toFile(path.join(dir, `${dex}.webp`));
      if ((dex % 100) === 0) console.log(`  #${dex}`);
    }
  }
  await Promise.all(Array.from({ length: 12 }, worker));
  if (fallbacks.length) console.log(`  HOME render instead of the artwork: ${fallbacks.join(", ")}`);
  if (failed.length) console.log(`  FAILED: ${failed.join(", ")}`);
  return failed.length === 0;
}

function parseFocus(focus) {
  if (!focus) return DEFAULT_FOCUS;
  const [x, y] = focus.split(/\s+/).map((v) => parseFloat(v) / 100);
  return [x, y];
}

/**
 * The same crop `object-fit: cover; object-position: <focus>` would show in a ANIME_W x ANIME_H box. A transparent
 * render without an explicit focus is first trimmed to the character.
 */
async function cropAnime(buf, focus, zoom = 1) {
  const trim = !focus && (await sharp(buf).metadata()).hasAlpha;
  if (trim) buf = await sharp(buf).trim({ threshold: 10 }).toBuffer();
  const img = sharp(buf);
  const { width: w, height: h } = await img.metadata();
  const aspect = ANIME_W / ANIME_H;
  const [fx, fy] = focus ? parseFocus(focus) : trim ? TRIMMED_FOCUS : DEFAULT_FOCUS;
  let left = 0, top = 0, cw = w, ch = h;
  if (w / h > aspect) {
    cw = Math.round(h * aspect);
  } else {
    ch = Math.round(w / aspect);
  }
  cw = Math.round(cw / zoom);
  ch = Math.round(ch / zoom);
  left = Math.round((w - cw) * fx);
  top = Math.round((h - ch) * fy);
  return img
    .extract({ left, top, width: cw, height: ch })
    .resize(ANIME_W, ANIME_H, { fit: "fill" })
    .webp({ quality: 82, alphaQuality: 90, effort: 6 });
}

/** The decks whose pictures come from a Fandom wiki: deck → (id → [path, cb, width?, focus?]). */
const WIKI_DECKS = {
  anime: ANIME,
  ...Object.fromEntries(
    ["jojo", "adventure", "arcane", "xmen"].map((deck) => [deck, JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "cara-sources", `${deck}.json`), "utf8"))]),
  ),
};

async function wikiDeck(deck) {
  const dir = path.join(OUT, deck);
  fs.mkdirSync(dir, { recursive: true });
  const todo = Object.entries(WIKI_DECKS[deck]).filter(([id]) => (!IDS || IDS.has(id)) && (FORCE || !exists(path.join(dir, `${id}.webp`))));
  console.log(`${deck}: ${todo.length} to build`);
  if (!todo.length) return true;
  const urlOf = ([, [p, cb, width]]) => `https://static.wikia.nocookie.net/${p}/revision/latest/scale-to-width-down/${width ?? 640}?cb=${cb}`;
  // Two characters may share one picture URL: keep every id that wants it.
  const wanted = new Map();
  for (const e of todo) wanted.set(urlOf(e), [...(wanted.get(urlOf(e)) ?? []), e]);
  // A local page with every picture, like the game page that used to hotlink them.
  const page = `<!doctype html><meta charset="utf-8"><body>${[...wanted.keys()].map((u) => `<img src="${u}" width="40">`).join("")}</body>`;
  const server = http.createServer((_, res) => res.end(page));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const puppeteer = require("puppeteer");
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
  const got = new Map();
  try {
    const tab = await browser.newPage();
    tab.on("response", async (res) => {
      const es = wanted.get(res.url());
      if (!es || !res.ok()) return;
      try {
        const buf = await res.buffer();
        for (const e of es) got.set(e[0], buf);
      } catch {}
    });
    await tab.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "networkidle0", timeout: 180000 });
    await sleep(500);
  } finally {
    await browser.close();
    server.close();
  }
  const failed = [];
  for (const [id, [, , , focus, zoom]] of todo) {
    const buf = got.get(id);
    if (!buf) {
      failed.push(id);
      continue;
    }
    await (await cropAnime(buf, focus, zoom)).toFile(path.join(dir, `${id}.webp`));
  }
  console.log(`  built ${todo.length - failed.length}${failed.length ? `, FAILED: ${failed.join(", ")}` : ""}`);
  return failed.length === 0;
}

const ok = [];
if ((!ONLY || ONLY === "pokemon") && !IDS) ok.push(await pokemon());
for (const deck of Object.keys(WIKI_DECKS)) if (!ONLY || ONLY === deck) ok.push(await wikiDeck(deck));
process.exit(ok.every(Boolean) ? 0 : 1);

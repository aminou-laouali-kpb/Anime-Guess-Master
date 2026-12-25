#!/usr/bin/env node
/* global Image, document -- used inside the browser page */
// Exporte le casting original vers le serveur :
// - artifacts/api-server/src/data/originals.json (sans les champs d'atelier) ;
// - artifacts/api-server/public/portraits/<id>.webp (l'app mobile ne lit pas le SVG).
// Usage : node tools/originals/export.mjs   (Playwright et Chromium requis)

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { portrait } from "./portrait.mjs";

const SIZE = 400; // pixels : net sur un téléphone en 3x
const here = dirname(fileURLToPath(import.meta.url));
const api = join(here, "../../artifacts/api-server");
const data = JSON.parse(readFileSync(join(here, "characters.originals.json"), "utf8"));

const out = data.map(({ bio: _bio, lot: _lot, appearance: _appearance, ...c }) => c);
writeFileSync(join(api, "src/data/originals.json"), `[\n${out.map((c) => `  ${JSON.stringify(c)}`).join(",\n")}\n]\n`);

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
const dir = join(api, "public/portraits");
mkdirSync(dir, { recursive: true });
const wanted = new Set(data.map((c) => `${c.id}.webp`));
for (const f of readdirSync(dir)) if (f.endsWith(".webp") && !wanted.has(f)) rmSync(join(dir, f));
let total = 0;
for (const c of data) {
  const url = await page.evaluate(
    async ([svg, size]) => {
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
      canvas.getContext("2d").drawImage(img, 0, 0, size, size);
      return canvas.toDataURL("image/webp", 0.85);
    },
    [portrait(c), SIZE],
  );
  const bytes = Buffer.from(url.split(",")[1], "base64");
  total += bytes.length;
  writeFileSync(join(dir, `${c.id}.webp`), bytes);
}
await browser.close();
console.log(`${data.length} personnages exportés, portraits : ${Math.round(total / 1024)} Ko`);

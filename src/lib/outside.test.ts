import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The games may not need files from other sites, neither on a deploy nor while loading: pictures, fonts and sounds live
// in the repo. Login, rooms and calls talk to the site's own services, listed here.
const SERVICES = [
  "www.w3.org", // the name of the SVG format, never requested
  "rtc.live.cloudflare.com", // credentials for the video call, asked by our server
];

const TEXT = /\.(tsx?|css|svg|html|json|webmanifest)$/;
const files = ["src", "public"].flatMap((root) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && TEXT.test(f.name) && !/\.test\.tsx?$/.test(f.name))
    .map((f) => join(f.parentPath, f.name))
);

describe("nada de outros sites", () => {
  it("lê o site inteiro", () => {
    expect(files.length).toBeGreaterThan(300);
  });

  it("nenhum endereço de fora no código, nos estilos e nos desenhos", () => {
    const found = files.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:https?:)?\/\/((?:[a-z0-9-]+\.)+[a-z]{2,})(?=[/"'`)\s:?]|$)/gi)]
        .filter((m) => !SERVICES.includes(m[1].toLowerCase()))
        .map((m) => `${file}: ${m[0]}`)
    );
    expect(found).toEqual([]);
  });

  it("nenhuma fonte baixada do Google na compilação", () => {
    expect(files.filter((file) => /next\/font\/google/.test(readFileSync(file, "utf8")))).toEqual([]);
  });
});

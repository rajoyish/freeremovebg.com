#!/usr/bin/env node
import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

// Must match DEFAULT_LANG and LANG_COOKIE in src/i18n/config.ts. Both are
// emitted into worker/region-map.js so the Worker and the browser agree on the
// cookie the language switcher writes.
const DEFAULT_LANG = "en";
const LANG_COOKIE = "lang";

const languages = JSON.parse(
  await readFile(resolve(ROOT, "src/i18n/languages.json"), "utf8"),
);

const regionEntries = [];
for (const lang of languages) {
  if (lang.code === DEFAULT_LANG) continue;
  for (const country of lang.countries) {
    regionEntries.push(`  ${JSON.stringify(country)}: ${JSON.stringify(lang.code)},`);
  }
}

const codes = languages.map((l) => `  ${JSON.stringify(l.code)},`).join("\n");

const out = `export const regionMap = {
${regionEntries.join("\n")}
};

export const supportedCodes = [
${codes}
];

export const defaultLang = ${JSON.stringify(DEFAULT_LANG)};

export const langCookie = ${JSON.stringify(LANG_COOKIE)};
`;

await writeFile(resolve(ROOT, "worker/region-map.js"), out, "utf8");
console.log("✅ Wrote worker/region-map.js");

// ---------------------------------------------------------------------------
// Use-case slug redirects.
//
// src/i18n/slugs.ts moved the localized use-case pages from the English slug to
// a translated one, and those English URLs were live and indexed. Each gets a
// permanent redirect so its ranking and inbound links transfer to the new URL
// instead of dying at a 404. Generated rather than hand-written for the same
// reason region-map.js is: the slugs have exactly one source of truth.
// ---------------------------------------------------------------------------

// Parsed out of the TS module so the Worker table can never drift from the map
// the site builds its links from. Fragile to reformatting, cheap to re-run —
// the assertion below fails the build if the shape stops matching.
const slugsSrc = await readFile(resolve(ROOT, "src/i18n/slugs.ts"), "utf8");

const routesBlock = slugsSrc.match(
  /export const USE_CASE_ROUTES[^=]*=\s*\{([\s\S]*?)\n\};/,
)?.[1];
if (!routesBlock) {
  throw new Error("Could not parse USE_CASE_ROUTES out of src/i18n/slugs.ts");
}

const renamedLangs = JSON.parse(
  slugsSrc
    .match(/export const RENAMED_USE_CASE_LANGS = (\[[^\]]*\])/)?.[1]
    ?.replace(/'/g, '"')
    ?.replace(/,\s*\]/, "]") ?? "[]",
);

const redirectEntries = [];
let currentLang = null;
for (const line of routesBlock.split("\n")) {
  const langMatch = line.match(/^\s{2}(\w+):\s*\{/);
  if (langMatch) {
    currentLang = langMatch[1];
    continue;
  }
  const slugMatch = line.match(/^\s{4}"([^"]+)":\s*"([^"]+)"/);
  if (slugMatch && currentLang && renamedLangs.includes(currentLang)) {
    const [, english, localized] = slugMatch;
    // Both forms. A live page gets slashless -> slashed normalized for free by
    // the asset layer, but a retired slug has no asset to normalize against, so
    // the bare form would 404 instead of redirecting.
    redirectEntries.push(
      `/${currentLang}/${english} /${currentLang}/${localized}/ 301`,
      `/${currentLang}/${english}/ /${currentLang}/${localized}/ 301`,
    );
  }
}

if (renamedLangs.length && redirectEntries.length === 0) {
  throw new Error(
    "RENAMED_USE_CASE_LANGS is non-empty but no redirects were parsed — " +
      "USE_CASE_ROUTES formatting probably changed.",
  );
}

// ---------------------------------------------------------------------------
// Trailing-slash redirects.
//
// The asset layer already sends /fr to /fr/, but with a 307. Google reads a
// temporary redirect as a weak canonical signal, and it still recrawls the
// slashless URLs the site used before trailingSlash: "always". These rules are
// matched before the asset layer, so those old URLs answer 301 instead.
//
// Limited to language homes and English top-level pages, the only slashless
// URLs Search Console reports. Deeper pages still get the asset layer's 307.
// ---------------------------------------------------------------------------

const englishPages = (await readdir(resolve(ROOT, "src/pages")))
  .filter((file) => /^[a-z-]+\.astro$/.test(file) && file !== "index.astro")
  .map((file) => file.replace(/\.astro$/, ""));

const useCaseSrc = await readFile(resolve(ROOT, "src/data/useCases.ts"), "utf8");
const useCaseSlugs = [
  ...(useCaseSrc
    .match(/export const USE_CASE_SLUGS[^=]*=\s*\[([\s\S]*?)\]/)?.[1]
    ?.matchAll(/["']([a-z0-9-]+)["']/g) ?? []),
].map((m) => m[1]);
if (useCaseSlugs.length === 0) {
  throw new Error("Could not parse USE_CASE_SLUGS out of src/data/useCases.ts");
}

const slashEntries = [
  ...languages.map((l) => l.code).filter((code) => code !== DEFAULT_LANG),
  ...englishPages,
  ...useCaseSlugs,
].map((path) => `/${path} /${path}/ 301`);

const redirects = `# Generated by scripts/gen-region-map.mjs — do not edit.
#
# Cloudflare Workers static-asset redirects, parsed by the ASSETS binding the
# same way public/_headers is, and applied before not_found_handling. The
# Worker itself cannot serve these: run_worker_first only covers "/" and
# "/api/count", so an unmatched asset elsewhere hits the 404 page without ever
# invoking it.

# @astrojs/sitemap writes sitemap-index.xml, but /sitemap.xml is the URL that
# was submitted to Search Console and linked from robots.txt for months.
/sitemap.xml /sitemap-index.xml 301

# Localized use-case pages moved from the English slug to a translated one
# (src/i18n/slugs.ts). These URLs were live and indexed, so each gets a 301 and
# its ranking follows the page instead of dying at a 404.

${redirectEntries.join("\n")}

# Old URLs without the trailing slash. The asset layer would answer these with
# a temporary 307; Google wants a permanent redirect to drop the old URL.

${slashEntries.join("\n")}
`;

await writeFile(resolve(ROOT, "public/_redirects"), redirects, "utf8");
console.log(`✅ Wrote public/_redirects (${redirectEntries.length + slashEntries.length} redirects)`);

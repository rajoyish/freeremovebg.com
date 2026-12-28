// Check the actual static output before the Workers upload.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = path => readFileSync(`dist/${path}`, 'utf8');
const record = read('ads.txt').match(/^google\.com,\s*(pub-\d{16}),\s*DIRECT,\s*f08c47fec0942fa0\s*$/m);
assert.ok(record, 'Missing or invalid Google DIRECT record in dist/ads.txt');
const client = `ca-${record[1]}`;
const loader = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
const pages = readdirSync('dist', { recursive: true }).filter(path => path.endsWith('.html'));
assert.ok(pages.includes('index.html'), 'Missing homepage');

let enabled = 0;
for (const path of pages) {
  const html = read(path);
  const scripts = html.match(/<script\b[^>]*adsbygoogle\.js[^>]*>/g) ?? [];
  const tags = html.match(/<meta\b[^>]*google-adsense-account[^>]*>/g) ?? [];
  const excluded = /^(af|fa|ne|sw)\//.test(path)
    || /(^|\/)(about|contact|privacy-policy|terms)\/index\.html$/.test(path)
    || /^(404|500)\.html$/.test(path);
  if (excluded) {
    assert.equal(scripts.length + tags.length, 0, `Unexpected ad code on ${path}`);
    continue;
  }
  if (path !== 'index.html' && !scripts.length && !tags.length) continue;
  assert.equal(scripts.length, 1, `Expected one AdSense loader on ${path}`);
  assert.equal(tags.length, 1, `Expected one account tag on ${path}`);
  assert.ok(scripts[0].includes(`src="${loader}"`), `Loader mismatch on ${path}`);
  assert.ok(tags[0].includes(`content="${client}"`), `Publisher mismatch on ${path}`);
  enabled++;
}
console.log(`Verified ads.txt and ${pages.length} pages. AdSense enabled on ${enabled}.`);

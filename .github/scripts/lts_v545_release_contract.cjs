'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'releases/v545/';
const previous = 'releases/v544/';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const provenance = read(root + 'provenance.json');
const current = process.env.LTS_MOBILE_RELEASE || 'v545';
assert.deepEqual(read('mobile/current.json'), {release: current, entry: '../releases/' + current + '/app.html'});
assert.equal(provenance.release, 'v545');
assert.equal(provenance.base_release, 'v544');
assert.equal(provenance.published_base_immutable, true);
const priorManifest = previous + 'manifest.json';
const prior = read(priorManifest);
assert.equal(prior.release, 'v544');
assert.equal(digest(priorManifest), '289ae58a80450d3d8b785c614ead30b190d35d672eb7b2160536ca9d0309b224');
for (const [file, hash] of Object.entries(prior.files)) {
  assert.equal(digest(previous + file), hash, 'Preserve V544 ' + file);
  assert(fs.existsSync(root + file), 'Retain ' + file);
}
const names = fs.readdirSync(root).filter(n => n !== 'manifest.json').sort();
const page = fs.readFileSync(root + 'app.html', 'utf8');
assert.match(page, /<title>LTS Wealth · V545<\/title>/);
assert.equal(page.split("'applications.js'").length, 2, 'Load the investment detail once');
assert.deepEqual(names, Object.keys(prior.files).sort(), 'Only public application assets');
for (const file of names.filter(name => name.endsWith('.js') && digest(root + name) !== prior.files[name])) {
  new (require('node:vm').Script)(fs.readFileSync(root + file, 'utf8'), {filename: file});
}
assert(page.includes("['applications.js','app-base.js','app-sections.js']"), 'Load investment helpers before their consumers');
const manifest = {
  release: 'v545',
  version: 'v545',
  base_release: 'v544',
  protected_manifest: {path: priorManifest, sha256: digest(priorManifest)},
  files: Object.fromEntries(names.map(n => [n, digest(root + n)]))
};
if (process.argv.includes('--write')) {
  fs.writeFileSync(root + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
}
assert.deepEqual(read(root + 'manifest.json'), manifest);

const bundle=fs.readFileSync(root+'app-sections.js','utf8');
const cards=fs.readFileSync(root+'lts-v312-card-review.js','utf8');
assert.equal(bundle.split(cards.trim()).length,2,'A single card implementation');
assert.deepEqual(names.filter(n=>manifest.files[n]!==prior.files[n]).sort(),
  ['app.html','index.html','provenance.json']);
const flow=fs.readFileSync(root+'index.html','utf8');
for(const label of ['Saldo anterior','Entradas','Saídas','Saldo final']) {
  assert(flow.includes("bankLabel('"+label+"')"), label);
}
assert.match(flow,/\.fx87-row\.fx87-bank[^{}]*::before\s*\{[^}]*content:\s*attr\(aria-label\)/);
console.log('Verified V545 bank labels and immutable V544.');

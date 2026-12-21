'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'releases/v542/';
const previous = 'releases/v541/';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const provenance = read(root + 'provenance.json');
const current = process.env.LTS_MOBILE_RELEASE || 'v542';
assert.deepEqual(read('mobile/current.json'), {release: current, entry: '../releases/' + current + '/app.html'});
assert.equal(provenance.release, 'v542');
assert.equal(provenance.base_release, 'v541');
assert.equal(provenance.published_base_immutable, true);
const priorManifest = previous + 'manifest.json';
const prior = read(priorManifest);
assert.equal(prior.release, 'v541');
assert.equal(digest(priorManifest), '2e4d92f2fc33311e537442d3182f0ba62f457bf9865a775ef68101bcde986e15');
for (const [file, hash] of Object.entries(prior.files)) {
  assert.equal(digest(previous + file), hash, 'Preserve V541 ' + file);
  assert(fs.existsSync(root + file), 'Retain ' + file);
}
const names = fs.readdirSync(root).filter(n => n !== 'manifest.json').sort();
const page = fs.readFileSync(root + 'app.html', 'utf8');
assert.match(page, /<title>LTS Wealth · V542<\/title>/);
assert.equal(page.split("'applications.js'").length, 2, 'Load the investment detail once');
assert.deepEqual(names, Object.keys(prior.files).sort(), 'Only public application assets');
for (const file of names.filter(name => name.endsWith('.js') && digest(root + name) !== prior.files[name])) {
  new (require('node:vm').Script)(fs.readFileSync(root + file, 'utf8'), {filename: file});
}
assert(page.includes("['applications.js','app-base.js','app-sections.js']"), 'Load investment helpers before their consumers');
const manifest = {
  release: 'v542',
  version: 'v542',
  base_release: 'v541',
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
  ['app-base.js','app-sections.js','app.html','applications.js','provenance.json']);
require('../../tests/investments.test.cjs');
console.log('Verified V542 investment assets and immutable V541.');

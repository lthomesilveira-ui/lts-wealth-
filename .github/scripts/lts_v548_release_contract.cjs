'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'releases/v548/';
const previous = 'releases/v547/';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const provenance = read(root + 'provenance.json');
const current = process.env.LTS_MOBILE_RELEASE || 'v548';
assert.deepEqual(read('mobile/current.json'), {release: current, entry: '../releases/' + current + '/app.html'});
assert.equal(provenance.release, 'v548');
assert.equal(provenance.base_release, 'v547');
assert.equal(provenance.published_base_immutable, true);
const priorManifest = previous + 'manifest.json';
const prior = read(priorManifest);
assert.equal(prior.release, 'v547');
assert.equal(digest(priorManifest), '359f1c2d66d229343c3c389552506a6d0a278fd80802309beda2833f8990e7d7');
for (const [file, hash] of Object.entries(prior.files)) {
  assert.equal(digest(previous + file), hash, 'Preserve V547 ' + file);
  assert(fs.existsSync(root + file), 'Retain ' + file);
}
const names = fs.readdirSync(root).filter(n => n !== 'manifest.json').sort();
const page = fs.readFileSync(root + 'app.html', 'utf8');
assert.match(page, /<title>LTS Wealth · V548<\/title>/);
assert.equal(page.split("'applications.js'").length, 2, 'Load the investment detail once');
assert.deepEqual(names, Object.keys(prior.files).sort(), 'Only public application assets');
for (const file of names.filter(name => name.endsWith('.js') && digest(root + name) !== prior.files[name])) {
  new (require('node:vm').Script)(fs.readFileSync(root + file, 'utf8'), {filename: file});
}
assert(page.includes("['applications.js','app-base.js','app-sections.js']"), 'Load investment helpers before their consumers');
const manifest = {
  release: 'v548',
  version: 'v548',
  base_release: 'v547',
  protected_manifest: {path: priorManifest, sha256: digest(priorManifest)},
  files: Object.fromEntries(names.map(n => [n, digest(root + n)]))
};
if (process.argv.includes('--write')) {
  fs.writeFileSync(root + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
}
assert.deepEqual(read(root + 'manifest.json'), manifest);

const changed = names.filter(name => manifest.files[name] !== prior.files[name]);
const components = {
  'app-base.js': ['lts-review-read.js','lts-v181-regression-closure.js','lts-v183-income-review.js'],
  'app-sections.js': ['lts-v226-card-composition.js','lts-v296-classifications.js','lts-v312-card-review.js']
};
for (const [file,sources] of Object.entries(components)) {
  const bundle = fs.readFileSync(root + file, 'utf8');
  for (const name of sources) {
    const source = fs.readFileSync(root + name, 'utf8').trim();
    assert.equal(bundle.split(source).length,2,'Test the exact bundled handler for ' + name);
  }
}
assert.deepEqual(changed, ['app.html','provenance.json',...Object.keys(components),...Object.values(components).flat()].sort());
assert.equal(page, fs.readFileSync(previous + 'app.html', 'utf8').replaceAll('V547', 'V548'));
console.log('Verified V548 review handlers, deployment manifest and preserved V547 assets.');

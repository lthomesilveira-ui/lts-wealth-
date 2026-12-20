'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'releases/v539/';
const previous = 'releases/v538/';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const provenance = read(root + 'provenance.json');
const current = process.env.LTS_MOBILE_RELEASE || 'v539';
assert.deepEqual(read('mobile/current.json'), {release: current, entry: '../releases/' + current + '/app.html'});
assert.equal(provenance.release, 'v539');
assert.equal(provenance.base_release, 'v538');
assert.equal(provenance.published_base_immutable, true);
const priorManifest = previous + 'manifest.json';
const prior = read(priorManifest);
assert.equal(prior.release, 'v538');
assert.equal(digest(priorManifest), 'e652358f4972ba737fd8e1f2571d3cdfbf575e4f89d612e83884c53b51fc3673');
for (const [file, hash] of Object.entries(prior.files)) {
  assert.equal(digest(previous + file), hash, 'Preserve V538 ' + file);
  assert(fs.existsSync(root + file), 'Retain ' + file);
}
const names = fs.readdirSync(root).filter(n => n !== 'manifest.json').sort();
const page = fs.readFileSync(root + 'app.html', 'utf8');
assert.match(page, /<title>LTS Wealth · V539<\/title>/);
assert.equal(page.split("'applications.js'").length, 2, 'Load the investment detail once');
assert.deepEqual(names, Object.keys(prior.files).sort(), 'Only public application assets');
for (const file of names.filter(name => name.endsWith('.js') && digest(root + name) !== prior.files[name])) {
  new (require('node:vm').Script)(fs.readFileSync(root + file, 'utf8'), {filename: file});
}
assert(page.includes("['applications.js','app-base.js','app-sections.js']"), 'Load investment helpers before their consumers');
const manifest = {
  release: 'v539',
  version: 'v539',
  base_release: 'v538',
  protected_manifest: {path: priorManifest, sha256: digest(priorManifest)},
  files: Object.fromEntries(names.map(n => [n, digest(root + n)]))
};
if (process.argv.includes('--write')) {
  fs.writeFileSync(root + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
}
assert.deepEqual(read(root + 'manifest.json'), manifest);
require('../../releases/v539/applications.js');
const {positionTotals} = globalThis.LTSApplications;
const testPosition = Object.freeze({
  as_of:'2026-06-12',cash:'531.10',d0:20.21,brokerage_available:2.65,available_total:'553.96',fgts:101,
  reported_cdb:Object.freeze({name:'CDB DI Bradesco',amount_brl:146.08,bank_status:'PENDING',
    application_date:'2026-06-11',source_date:'2026-06-12',liquidity_confirmed:false})
});
const reported = changes => ({...testPosition,reported_cdb:{...testPosition.reported_cdb,...changes}});
for (const bank_status of ['PENDING','POSTED']) {
  assert.deepEqual(positionTotals(reported({bank_status})), {combined:70004,immediate:55396});
}
for (const changes of [{amount_brl:0},{liquidity_confirmed:true},{bank_status:'REVERSED'},{source_date:'2026-06-13'}]) {
  assert.equal(positionTotals(reported(changes)),null);
}
for (const changes of [{reported_cdb:null},{cash:null},{d0:' '},{brokerage_available:[]},{available_total:553.97},
                        {d0:166.29,available_total:700.04,reported_cdb:null}]) {
  assert.equal(positionTotals({...testPosition,...changes}),null);
}
console.log('Verified V539 assets (' + names.length + ') and immutable V538.');

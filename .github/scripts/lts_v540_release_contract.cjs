'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'releases/v540/';
const previous = 'releases/v539/';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const provenance = read(root + 'provenance.json');
const current = process.env.LTS_MOBILE_RELEASE || 'v540';
assert.deepEqual(read('mobile/current.json'), {release: current, entry: '../releases/' + current + '/app.html'});
assert.equal(provenance.release, 'v540');
assert.equal(provenance.base_release, 'v539');
assert.equal(provenance.published_base_immutable, true);
const priorManifest = previous + 'manifest.json';
const prior = read(priorManifest);
assert.equal(prior.release, 'v539');
assert.equal(digest(priorManifest), 'b41086ebeb46c9a62b7ff5c11bdb5af6361558ba30280fce6538370308f7cf64');
for (const [file, hash] of Object.entries(prior.files)) {
  assert.equal(digest(previous + file), hash, 'Preserve V539 ' + file);
  assert(fs.existsSync(root + file), 'Retain ' + file);
}
const names = fs.readdirSync(root).filter(n => n !== 'manifest.json').sort();
const page = fs.readFileSync(root + 'app.html', 'utf8');
assert.match(page, /<title>LTS Wealth · V540<\/title>/);
assert.equal(page.split("'applications.js'").length, 2, 'Load the investment detail once');
assert.deepEqual(names, Object.keys(prior.files).sort(), 'Only public application assets');
for (const file of names.filter(name => name.endsWith('.js') && digest(root + name) !== prior.files[name])) {
  new (require('node:vm').Script)(fs.readFileSync(root + file, 'utf8'), {filename: file});
}
assert(page.includes("['applications.js','app-base.js','app-sections.js']"), 'Load investment helpers before their consumers');
const manifest = {
  release: 'v540',
  version: 'v540',
  base_release: 'v539',
  protected_manifest: {path: priorManifest, sha256: digest(priorManifest)},
  files: Object.fromEntries(names.map(n => [n, digest(root + n)]))
};
if (process.argv.includes('--write')) {
  fs.writeFileSync(root + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
}
assert.deepEqual(read(root + 'manifest.json'), manifest);
require('./lts_v540_applications.cjs');
const review=require('../../releases/v540/lts-review-read.js');
const row={source_ref:'test',source_table:'sample'};
const ack={...row,ok:true,resolved:true};
assert.equal(review.confirmed(ack,row),true);
for(const diff of [{ok:false},{resolved:false},{source_ref:'other'},{source_table:'other'}]){
  assert.equal(review.confirmed({...ack,...diff},row),false);
}
const other={...row,source_table:'other'};
const data={rows:[row,other],decision_rows:[row,other],row_count:2,matched_count:2};
assert.deepEqual(review.withoutResolved(data,row),{rows:[other],decision_rows:[other],row_count:1,matched_count:1});
assert.equal(data.row_count,2);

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
console.log('Verified V540 assets (' + names.length + ') and immutable V539.');

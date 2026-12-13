const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../trainer/lib/ranges.js');
const C = require('../trainer/core.js');

// 169 classes must represent every two-card combination exactly once.
assert.deepEqual(R.countCombos(() => ({act:{call:1}})), {
  actions: {call:1326}, unknown:0, total:1326,
});
// AA=6, AKs=4, AKo=12 split equally between call/raise.
const known = R.countCombos(h => ({act:
  h === 'AA' ? {call:1} : h === 'AKs' ? {raise:1} :
    h === 'AKo' ? {call:0.5,raise:0.5} : {fold:1},
}));
assert.deepEqual(known, {actions:{call:12,raise:10,fold:1304},unknown:0,total:1326});
assert.deepEqual(R.countCombos(h => h === 'AA' ? null : {act:{fold:1}}), {
  actions:{fold:1320},unknown:6,total:1326,
});
// A half-frequency AA open followed by a half-frequency call is 1.5 combos.
assert.deepEqual(R.countCombos(() => ({act:{call:0.5,fold:0.5}}), h => h === 'AA' ? 0.5 : 0), {
  actions:{call:1.5,fold:1.5},unknown:0,total:3,
});
assert.deepEqual(R.countCombos(() => null, h => h === 'AKs' ? 0.25 : 0), {
  actions:{},unknown:1,total:1,
});

const raw = fs.readFileSync(path.join(__dirname,'../trainer/data/ranges.js'),'utf8');
const db = R.index(JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1)));
let cases=0, mixed=false, unknown=false;
for (const spot of db.spots) for (const stack of C.sampleStacks(spot)) {
  const sizes = spot.open_size != null ? [spot.open_size] : [null,2,2.2,2.3,2.7,3];
  for (const size of sizes) {
    const summary=R.countCombos(h=>R.resolve(spot,h,{stack,size}));
    assert.equal(summary.total,1326);
    assert(Math.abs(Object.values(summary.actions).reduce((a,b)=>a+b,0)+summary.unknown-1326)<1e-8, spot.id);
    assert(Object.values(summary.actions).every(n=>Number.isFinite(n)&&n>=0));
    for (const h of R.HANDS) {
      const rule=R.resolve(spot,h,{stack,size});
      if (rule && Object.keys(rule.act).length>1) mixed=true;
    }
    unknown ||= summary.unknown>0;
    cases++;
  }
}
assert(mixed && unknown);
console.log(`PASS: exact 6/4/12 combos, mixed/preceding frequencies, missing data; ${cases} chart conditions conserve 1326 combos`);

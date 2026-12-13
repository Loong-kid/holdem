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
function groupsAt(id, stack, size = 2.3) {
  const spot = db.byId['vs_open/' + id];
  return R.countThreeBets(spot, new Map(R.HANDS.map(hand => [hand, R.resolve(spot,hand,{stack,size})])), stack);
}
const btn = groupsAt('50bbplus/btn_vs_co',82);
assert.deepEqual(Object.values(btn).map(g=>g.combos),[44,0,52,40]);
assert(btn.candidate.hands.includes('A2s'));
assert(btn.value.hands.includes('AA'));
assert.deepEqual(btn.value.byConvention,[]);
assert(btn.unclear.hands.includes('AQo')); // Calling a 4-bet isn't proof of value.
assert.equal(groupsAt('50bbplus/btn_vs_co',65).unclear.combos,20);
assert(groupsAt('40_50bb/utg1_vs_utg',43).unclear.hands.includes('AQo')); // 3B/Fold alone isn't proof either.
assert.deepEqual(Object.values(groupsAt('defending/vs_40pct',null,null)).map(g=>g.combos),[96,66,0,0]);
assert.deepEqual(Object.values(groupsAt('20bb/sb_vs_co',27)).map(g=>g.combos),[46,28,0,12]);
assert(groupsAt('20bb/bb_vs_co',27).value.hands.includes('AKs'));
assert(groupsAt('50bbplus/btn_vs_utg',74).value.hands.includes('QQ'));
assert(groupsAt('50bbplus/btn_vs_utg',76).value.byConvention.includes('QQ'));
const premiums = ['AA','AKs','AKo','KK','QQ'];
const mp = groupsAt('50bbplus/mp_vs_utg',82);
assert.deepEqual(mp.value.byConvention,premiums);
assert.equal(mp.value.combos,34);
assert.equal(mp.unclear.combos,20);
const split = R.countThreeBets({kind:'vs_open',grid:{QQ:0,AA:0,AKs:0},legend:[{label:'3B + Call 4B'}]},
  new Map([['QQ',{act:{raise:0.5,call:0.5},src:'inferred'}],['AA',{act:{jam:1}}],['AKs',{act:{call:1}}]]),62);
assert.deepEqual(split.value.hands,['QQ']);
assert.equal(split.value.combos,3);
const jamBack = {act:{raise:1},then:{vs_raise:[{act:{jam:1}}]}};
const synthetic = {kind:'vs_open',grid:{A5s:0,A4s:1,A3s:2,A2s:3},
  legend:['3bet/Broke','3B + 5B Bluff','3B Bluff','3B / Fold'].map(label=>({label}))};
const sample = R.countThreeBets(synthetic,new Map([['A5s',jamBack],['A4s',jamBack],
  ['A3s',jamBack],['A2s',{act:{raise:1}}]]));
assert.deepEqual(sample.unclear.hands,['A5s','A4s','A2s']);
assert.deepEqual(sample.bluff.hands,['A3s']);
assert.equal(R.countThreeBets({kind:'open'},new Map()),null);
let cases=0, mixed=false, unknown=false;
for (const spot of db.spots) for (const stack of C.sampleStacks(spot)) {
  const sizes = spot.open_size != null ? [spot.open_size] : [null,2,2.2,2.3,2.7,3];
  for (const size of sizes) {
    const summary=R.countCombos(h=>R.resolve(spot,h,{stack,size}));
    assert.equal(summary.total,1326);
    assert(Math.abs(Object.values(summary.actions).reduce((a,b)=>a+b,0)+summary.unknown-1326)<1e-8, spot.id);
    assert(Object.values(summary.actions).every(n=>Number.isFinite(n)&&n>=0));
    const rules = new Map();
    for (const h of R.HANDS) {
      const rule=R.resolve(spot,h,{stack,size});
      rules.set(h,rule);
      if (rule && Object.keys(rule.act).length>1) mixed=true;
    }
    if (spot.kind === 'vs_open') {
      const breakdown=R.countThreeBets(spot,rules,stack);
      for(const h of premiums) assert.equal(breakdown.value.hands.includes(h),rules.get(h)?.act.raise>0,spot.id+' '+h);
      const groups=Object.values(breakdown);
      assert.equal(groups.reduce((sum,g)=>sum+g.combos,0),summary.actions.raise||0,spot.id);
      assert.deepEqual(groups.flatMap(g=>g.hands).sort(),R.HANDS.filter(h=>rules.get(h)?.act.raise>0).sort());
    }
    unknown ||= summary.unknown>0;
    cases++;
  }
}
assert(mixed && unknown);
console.log(`PASS: exact 6/4/12 combos, mixed/preceding frequencies, missing data; ${cases} chart conditions conserve 1326 combos`);

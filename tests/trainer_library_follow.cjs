const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../trainer/lib/ranges.js');
const C = require('../trainer/core.js');
const raw = fs.readFileSync(path.join(__dirname,'../trainer/data/ranges.js'),'utf8');
const db = R.index(JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1)));
const initial = (s,stack) => new Map(R.HANDS.map(h=>[h,R.resolve(s,h,{stack,size:s.open_size ?? 2.3})]));
const counts = response => R.countCombos(h=>response.rules.get(h),h=>response.weights.get(h)||0);
function at(id,stack,branch,size=2.8,infer=false) {
  const spot = db.byId[id], first = initial(spot,stack);
  const choice = C.libraryPaths(spot,first).find(p=>p.id===branch);
  assert(choice, id+' '+branch);
  return C.libraryResponse(spot,first,choice,{stack,size,infer});
}
const utg = 'open/openraising_40_100bb/utg2';
const ip = 'raise-vs_raise-ip', oop = 'raise-vs_raise-oop';
assert.deepEqual(counts(at(utg,48,ip)),{total:196,actions:{raise:24,call:64,fold:76},unknown:32});
assert.deepEqual(counts(at(utg,48,oop)),{total:196,actions:{raise:24,call:44,fold:76},unknown:52});
assert.deepEqual(counts(at(utg,48,ip,2.8,true)),{total:196,actions:{raise:38,call:78,fold:80},unknown:0});
assert.equal(at(utg,48,ip).groups.get('A5s'),'bluff4');
assert.equal(at(utg,48,ip).groups.get('AA'),'value4');
const mp='open/openraising_40_100bb/mp';
assert.equal(counts(at(mp,55,oop,2.8)).actions.call,88);
assert.equal(counts(at(mp,55,oop,3)).actions.call,62);
const btn='vs_open/50bbplus/btn_vs_co';
assert.deepEqual(counts(at(btn,82,'raise-vs_raise')),{total:136,actions:{call:40,fold:52},unknown:44});
assert.deepEqual(counts(at(btn,82,'raise-vs_jam')),{total:136,actions:{call:44},unknown:92});
assert.equal(counts(at('vs_open/20bb/bb_vs_co',27,'raise-vs_raise')).total,116);
assert.equal(counts(at('open/25bbplus_from_sb/50bbplus',100,'after-four-bet')).actions.call,52);
assert.equal(counts(at('open/openraising_20_40bb/sb_mixed',25,'limp-vs_raise')).total,833);
let cases=0, sources=0;
for (const s of db.spots) {
  let any=false;
  const [lo,hi] = s.stack || [0,0];
  for (let n=lo; n<=Math.max(lo,hi===100?hi:hi-1); n++) {
    const stack=s.stack?n:null, first=initial(s,stack);
    const paths=C.libraryPaths(s,first);
    if (paths.length) any=true;
    assert.equal(new Set(paths.map(p=>p.id)).size,paths.length);
    for(const p of paths) for(const size of p.hasSize?[2.8,3,3.5,4]:[2.8]) for(const infer of [false,true]) {
      const view=C.libraryResponse(s,first,p,{stack,size,infer});
      const sum=counts(view);
      assert.equal(sum.total,view.total);
      assert.equal(Object.values(sum.actions).reduce((t,v)=>t+v,0)+sum.unknown,view.total);
      if (!infer) assert.equal(view.inferred.size,0);
      for (const [h,weight] of view.weights) {
        assert(weight>0 && weight<=first.get(h).act[p.after]);
        if (!infer) assert.notEqual(view.rules.get(h)?.src,'inferred');
      }
      cases++;
    }
  }
  if (any) sources++;
}
console.log('PASS: '+sources+' source charts, '+cases+' follow-up conditions including unknowns and mixed weights');

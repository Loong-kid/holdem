const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const C = require("../trainer/core.js");
const R = require("../trainer/lib/ranges.js");
const raw = fs.readFileSync(path.join(__dirname, "../trainer/data/ranges.js"), "utf8");
const db = R.index(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}")+1)));
const seen = new Set();

for (let stack=10; stack<=100; stack++) {
  const heroes = new Set();
  const targets = [false,true].map(includeJam => C.openingTargets(db,stack,includeJam));
  for (let i=0; i<7; i++) {
    const question = C.drawOpeningChart(db, String(stack), null, () => i/7+.01);
    const {spot} = question;
    assert.equal(question.stack, stack);
    assert.equal(spot.stack[0], stack < 20 ? 10 : stack < 40 ? 20 : 40);
    heroes.add(spot.hero);
    seen.add(spot.id);
    assert.notEqual(C.drawOpeningChart(db,stack,spot.hero,()=>0).spot.hero,spot.hero);
    assert.equal(C.drawOpeningChart(db,stack,spot.hero,()=>0,[spot.hero]).spot.id,spot.id);
    const resolve = hand => R.resolve(spot,hand,{stack});
    const totals = R.countCombos(resolve);
    assert.equal(totals.unknown,0);
    for (const includeJam of [true,false]) {
      const target = new Set(R.HANDS.filter(h => resolve(h).act.raise || (includeJam && resolve(h).act.jam)));
      const g = C.gradeOpeningChart(question,target,includeJam);
      assert.equal(g.target, totals.actions.raise+(includeJam ? totals.actions.jam||0 : 0));
      assert.equal(targets[Number(includeJam)][spot.hero],g.target);
      assert.equal(g.errors,0);
      assert.equal(g.pts,100);
      assert.equal(g.verdict,"correct");
    }
  }
  assert.deepEqual(heroes,new Set(C.POS_ORDER.slice(0,7)));
}
assert.equal(seen.size,21);
for (const mode of ["all","10-19","20-39","40-100",10,20,40,100]) {
  for (const hero of ["CO","BTN"]) {
    const other = hero === "CO" ? "BTN" : "CO";
    assert.equal(C.drawOpeningChart(db,mode,hero,()=>.9,["CO","BTN"]).spot.hero,other);
  }
  const positions = ["UTG1","HJ","BTN"];
  const drawn = [0,.5,.999].map(n => C.drawOpeningChart(db,mode,null,()=>n,positions).spot.hero);
  assert.deepEqual(new Set(drawn),new Set(positions));
}
assert.throws(()=>C.drawOpeningChart(db,48,null,()=>0,["BB"]));
for (const [i,[lo,hi]] of C.STACK_BANDS.entries()) {
  for(const [rnd,expected] of [[0,lo],[.99999,hi]]) {
    assert.equal(C.drawOpeningChart(db,lo+"-"+hi,null,()=>rnd).stack,expected);
    const numbers = [i/3+.01,rnd,0];
    assert.equal(C.drawOpeningChart(db,"all",null,()=>numbers.shift()).stack,expected);
  }
}
assert.throws(()=>C.drawOpeningChart(db,101));
const q = C.drawOpeningChart(db,48,null,()=>0);
const picks = new Set(R.HANDS.filter(h=>R.resolve(q.spot,h,{stack:q.stack}).act.raise));
const perfect = C.gradeOpeningChart(q,picks,false);
assert.equal(C.gradeOpeningChart(q,new Set(),false).pts,0);
picks.delete("AA");
picks.delete("AKs");
picks.add("72o");
const g = C.gradeOpeningChart(q,picks,false);
assert.equal(g.missed,10);
assert.equal(g.excess,12);
assert.equal(g.pts,78);
const prog = C.newProgress();
assert.equal(C.record(prog,q,g),78);
assert.equal(C.record(prog,q,perfect),100);
assert.equal(C.record(prog,q,perfect),100);
assert.equal(prog.score,278);
assert.deepEqual(prog.review,[]);
assert.deepEqual(prog.spots,{});
assert.deepEqual(prog.stages.openChart,{n:3,ok:2,streak:2,bestStreak:2,score:278});
C.resetScores(prog,"openChart");
assert.equal(prog.score,0);
assert.equal(prog.stages.openChart.n,3);
console.log("PASS: 21 charts, 7 positions x 91 stacks x 2 scopes, mixed modes, exact combo errors and separate score");

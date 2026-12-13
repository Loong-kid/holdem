const assert = require('node:assert/strict');
const C = require('../trainer/core.js');
const question = id => ({stageId:id,spot:{id:id+'/test'},step:'vs3bet'});
const right = {verdict:'correct',pts:100};
const wrong = {verdict:'wrong',pts:-40};

const p=C.newProgress();
assert.equal(C.record(p,question('open'),right),105);
assert.equal(C.record(p,question('open'),right),110);
assert.equal(C.record(p,question('push'),right),105);
assert.equal(p.stages.open.score,215);
assert.equal(p.stages.push.score,105);
assert.equal(p.score,320);
assert.equal(C.record(p,question('open'),right),115);
C.record(p,question('push'),wrong);
assert.equal(p.stages.push.streak,0);
assert.equal(p.stages.open.streak,3);
assert.equal(p.stages.open.score,330);
C.record(p,question('push'),{...wrong,pts:-500});
assert.equal(p.stages.push.score,0);
assert.equal(p.score,330);
assert.equal(C.record(p,question('push'),right),105);

// Retain the exact unassignable old total and all learning records.
const old={v:1,score:1234,answered:60,correct:50,streak:9,bestStreak:12,
  stages:{open:{n:60,ok:50}},spots:{one:{n:7,ok:5}},
  review:[{spot:'one',hand:'AA',due:63,box:0}],settings:{ante:'none',sound:false}};
const original=structuredClone(old);
const migrated=C.restoreProgress(old);
assert.deepEqual(old,original);
assert.equal(migrated.legacyScore,1234);
assert.equal(migrated.stages.open.score,0);
assert.equal(migrated.stages.open.streak,0);
assert(C.isUnlocked(migrated,C.STAGES.find(s=>s.id==='push')));
assert.equal(C.record(migrated,question('open'),right),105);
assert.equal(migrated.score,1339);
const restored=C.restoreProgress(JSON.parse(JSON.stringify(migrated)));
assert.deepEqual(restored,migrated);
const history={answered:restored.answered,correct:restored.correct,stages:structuredClone(restored.stages),
  spots:structuredClone(restored.spots),review:structuredClone(restored.review),settings:structuredClone(restored.settings)};
C.record(restored,question('push'),right);
const push=structuredClone(restored.stages.push);
C.resetScores(restored,'open');
assert.equal(restored.stages.open.score,0);
assert.equal(restored.stages.open.streak,0);
assert.equal(restored.stages.open.n,history.stages.open.n);
assert.deepEqual(restored.stages.push,push);
assert.equal(restored.score,1234+push.score);
assert.deepEqual(restored.review,history.review);
C.resetScores(restored);
assert.equal(restored.score,0);
assert.equal(restored.legacyScore,0);
assert.equal(restored.bestStreak,0);
assert.equal(restored.stages.open.ok,history.stages.open.ok);
assert.deepEqual(restored.spots['open/test'],history.spots['open/test']);
assert.deepEqual(restored.review,history.review);
assert.deepEqual(restored.settings,history.settings);
assert(C.isUnlocked(restored,C.STAGES.find(s=>s.id==='push')));
assert.equal(restored.answered,history.answered+1);
assert.equal(restored.correct,history.correct+1);
assert.throws(()=>C.resetScores(restored,'not-a-stage'));
assert.equal(C.record(restored,question('push'),right),105);
console.log('PASS isolated scores/streaks/floors, legacy migration/reload, scoped/all score resets, mastery/unlocks/review preserved');

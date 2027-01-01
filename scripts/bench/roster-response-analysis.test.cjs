
const assert=require('assert/strict'),{analyze}=require('./roster-response-analysis.cjs');
const base={roster:['one'],sizes:[3],seeds:[17,83],errors:[],cases:[]};
for(const [mode,seed]of [['local',0],['online',17],['online',83]])base.cases.push({name:mode+seed,mode,seed,seats:3,characters:['one'],passed:true,views:[{seat:0,ordering:[{lane:'down',order:1},{lane:'down',order:2}],actions:[1,-1].flatMap(facing=>['Move','Attack','Shield','Jump'].map(action=>({facing,action,responseMs:0,art:true})))}]});
assert.equal(analyze(base).passed,true);assert.equal(analyze(base).comparisons.length,8);
const omitted=structuredClone(base);omitted.cases.pop();assert.equal(analyze(omitted).missing.length,8);assert.equal(analyze(omitted).passed,false);
const failed=structuredClone(base);failed.cases[1].passed=false;assert.equal(analyze(failed).missing.length,8);
const bad=structuredClone(base);bad.cases[1].views[0].ordering.push({lane:'down',order:1});assert.equal(analyze(bad).orderingViolations.length,1);assert.equal(analyze(bad).passed,false);
console.log('Roster response analysis checks passed');

const {analyze}=require('./canonical-hitlag-input-analysis.cjs');
exports.verify=(combat,acceptedEdges)=>{
 const arms=combat.views.flatMap((v,i)=>{const matched=analyze({hitlagArms:v.hitlagArms,inputSamples:combat.inputSamples},combat.statuses[i].id,acceptedEdges);return matched.arms.map(a=>{const original=v.hitlagArms.find(b=>b.id===a.id),entry=a.matched.map(x=>x?.hitlag);return {...a,seat:i,startAt:original.startAt,missedStart:original.missedStart===true,boundaryObservations:original.boundaryObservations,entry,passed:original.startAt===3&&!original.missedStart&&a.completed&&entry.length===3&&entry.every((n,index)=>n===3-index)};});});
 const expected=combat.checks.filter(c=>c.hitlagProbe===true).length*2;
 return {passed:expected>0&&arms.length===expected&&arms.every(a=>a.passed),expected,completed:arms.filter(a=>a.passed).length,failed:arms.filter(a=>!a.passed),arms};
};

exports.verify=views=>{
 const missed=[],unknown=[],deferred=[];
 for(const [seat,v] of views.entries())for(const c of v.hitlag.contacts){
  if(c.classification==='available-missed')(c.recoveryShown?deferred:missed).push({seat,...c});
  if(['unmeasured','revised-payload-unmeasured','unobserved'].includes(c.classification))unknown.push({seat,...c});
 }
 return {passed:views.length>0&&missed.length===0&&unknown.length===0,missed,unknown,deferred};
};

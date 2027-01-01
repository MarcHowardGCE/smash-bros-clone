/** Test-only keyboard driver. Observe prepared wire commands; never advance the model. */
export function observeHitlagProbe(arm,sample){
 if(arm.done||sample.phase!==arm.phase)return;
 const frozen=sample.sampledHitlag>0;
 if(frozen)arm.frozenSamples=(arm.frozenSamples??0)+1;
 if(!arm.stage&&!frozen)return;
 // A prepared post-tick three is an opportunity to queue the next real key
 // before the following pacing check rebases an unissued neutral slot.
 // This only initiates the keyboard probe; actual 3/2/1 receipts still decide it.
 if(!arm.stage&&arm.startAt!==undefined&&(arm.startAt!==3||sample.sampledHitlag!==3||sample.sampledHead!==sample.tick))return;
 arm.observations??=[];
 arm.observations.push({tick:sample.tick,seq:sample.seq,head:sample.sampledHead,hitlag:sample.sampledHitlag,pressed:sample.pressed,released:sample.released});
 const expected=arm.stage===2?sample.released&64:sample.pressed&64;
 if(arm.stage&&(!expected||sample.seq<=arm.edges.at(-1).afterSeq))return;
 if(arm.stage===3){arm.done=true;return;}
 const type=arm.stage===1?'keyup':'keydown';
 const edge={type,head:sample.sampledHead,hitlag:sample.sampledHitlag,afterSeq:sample.seq,afterTick:sample.tick};
 arm.edges.push(edge);arm.stage++;
 return edge;
};

/** Forecast only the next eligible slot; actual prepared/accepted counters remain the gate. */
export function beginHitlagBoundary(arm,slot){
 if(arm.done||arm.stage||arm.startAt!==3||slot.phase!==arm.phase||!slot.allowed||!Number.isSafeInteger(slot.nextTick)||!Number.isSafeInteger(slot.nextSeq)||slot.nextTick<=slot.head||!(slot.hitlag>0))return;
 const entry=Math.max(0,slot.hitlag-(slot.nextTick-slot.head-1));
 arm.boundaryObservations??=[];arm.boundaryObservations.push({...slot,forecastEntry:entry});
 if(entry>3)return;
 if(entry<3){arm.missedStart=true;arm.done=true;return;}
 const edge={type:'keydown',head:slot.head,hitlag:slot.hitlag,forecastEntry:entry,afterSeq:slot.nextSeq-1,afterTick:slot.nextTick-1};
 arm.edges.push(edge);arm.stage=1;return edge;
}

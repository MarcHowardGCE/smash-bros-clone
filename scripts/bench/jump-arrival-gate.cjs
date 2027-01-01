/** Test-only FIFO application-arrival burst. Does not edit command bytes/ticks. */
exports.install=(io,getAuthority,decode,age=14,schedule=setTimeout)=>{
 if(age!==14)throw Error('Recorded Jump gate supports target age14 only');
 let trial='setup',triggered=false,records=[];const lanes=[];
 io.on('connection',socket=>{const queue=[];let waiting=false;const lane={get waiting(){return waiting;}};lanes.push(lane);
  const drain=()=>{if(waiting||!queue.length)return;const item=queue.shift(),authority=getAuthority();let command;
   if(item.args[0]==='canonical:input')command=decode(item.args[1]);
   if(!triggered&&command&&command.playerId===authority?.players?.[1]&&(command.input.pressed&4)){
    triggered=true;waiting=true;const record={trial,owner:command.playerId,tick:command.tick,seq:command.seq,targetAge:age,queuedLogical:authority.logicalTick};records.push(record);
    const release=()=>{const current=getAuthority();if(current.logicalTick<command.tick+age){schedule(release,2);return;}record.deliveredLogical=current.logicalTick;record.actualAge=current.logicalTick-command.tick;record.queuedPackets=queue.length;waiting=false;item.next();drain();};release();
   }else{item.next();drain();}
  };
  socket.use((args,next)=>{queue.push({args,next});drain();});
 });
 return {reset(name){if(lanes.some(l=>l.waiting))throw Error('Jump gate still holds a prior trial');trial=name;triggered=false;records=[];},summary(){return {targetAge:age,records};}};
};

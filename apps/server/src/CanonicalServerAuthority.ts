import{RollbackMatch,type RollbackAnchor}from'@smash/engine/rollback';
import{parseTickCommand,type TickCommand,type CommandResult}from'@smash/engine';
import type{InputEvent,HitEventData,KOEventData}from'@smash/shared';

/** Server-only bounded authority. Never accepts client-provided simulation state. */
export class CanonicalServerAuthority{
  private readonly model:RollbackMatch;
  private readonly players:readonly string[];
  private logical:number;
  private settled:number;
  private published:number;
  constructor(initial:RollbackAnchor['simulation'],epoch:string,private readonly lateTicks=12){
    if(!Number.isSafeInteger(lateTicks)||lateTicks<0||lateTicks>30)throw Error('Invalid late-input window');
    this.model=new RollbackMatch(initial,epoch,120,60,6,true,true,true);this.players=Object.keys(initial.data.state.players);
    this.logical=this.settled=this.published=initial.data.tick;
  }
  get logicalTick():number{return this.logical;}
  get settledTick():number{return this.settled;}
  policy(command:TickCommand):CommandResult|undefined{
    if(command.tick<=this.settled&&!this.model.inputAt(command.playerId,command.tick))return 'too-old';
    return undefined;
  }
  receive(owner:string,packet:unknown):CommandResult{
    const command=parseTickCommand(packet);if(!command||command.playerId!==owner)return 'invalid';
    const rejected=this.policy(command);if(rejected)return rejected;
    return this.model.submit(owner,command,this.logical+1);
  }
  step():{simulation:RollbackAnchor['simulation'];confirmedSeq:Record<string,number>;events:{tick:number;hits:HitEventData[];kos:KOEventData[]}[]}{
    if(this.model.reconcileInputs().status!=='replayed')throw Error('Authority replay budget exceeded');
    this.logical++;
    let steps=0;while(this.model.tick<this.logical&&steps++<60)if(!this.model.advance())break;
    if(this.model.tick<this.logical&&!this.model.checkpoint().simulation.data.state.winnerId&&this.model.checkpoint().simulation.data.state.matchPhase!=='result')throw Error('Authority catch-up exceeded');
    while(this.settled<this.model.tick){
      const next=this.settled+1;
      if(next>this.logical-this.lateTicks&&!this.players.every(id=>this.model.inputAt(id,next)))break;
      this.settled=next;
    }
    const anchor=this.anchor(),events=[];
    for(let tick=this.published+1;tick<=this.settled;tick++){
      const output=this.model.eventsAt(tick);if(output&&(output.hits.length||output.kos.length))events.push({tick,...output});
    }
    this.published=this.settled;
    return {simulation:anchor.simulation,confirmedSeq:Object.fromEntries([...anchor.held].map(([id,last])=>[id,last.input.seq])),events};
  }
  anchor():RollbackAnchor{
    const anchor=this.model.checkpointAt(this.settled);if(!anchor)throw Error('Committed checkpoint unavailable');return anchor;
  }
}

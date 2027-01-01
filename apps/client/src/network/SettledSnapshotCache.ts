import type {StateSnapshot} from '@smash/shared';
/** Detached authoritative UI cache. Never populated from predicted render state. */
export class SettledSnapshotCache{
 private latest:StateSnapshot|null=null;
 publish(snapshot:StateSnapshot):void{this.latest=structuredClone(snapshot);}
 read():StateSnapshot|null{return this.latest?structuredClone(this.latest):null;}
 clear(preserveResult=false):void{if(!preserveResult||this.latest?.matchPhase!=='result')this.latest=null;}
}

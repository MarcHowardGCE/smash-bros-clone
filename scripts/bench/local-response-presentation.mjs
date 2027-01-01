// Mirrors main.ts: snapshot callbacks update artwork; Pixi draws once per ticker frame.
export function createLocalResponsePresentation(ticker,update,draw,priority){
 let latest,stopped=false;
 const onFrame=()=>{if(!stopped&&latest)draw(latest);};
 ticker.add(onFrame,undefined,priority);
 return {snapshot(state){if(stopped)return;update(state);if(!stopped)latest=state;},stop(){if(stopped)return;stopped=true;latest=undefined;ticker.remove(onFrame);}};
}

// Read-only model trace around native input preparation; no game state mutation.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const filename=path.join(__dirname,'canonical-negotiation.cjs');let source=fs.readFileSync(filename,'utf8');
const target='   const send=c.sendInput.bind(c);';
if(!source.includes(target))throw Error('Prepare diagnostic target changed');
source=source.replace(target,`   w.pollingModel=[];const prepare=pilot.prepare.bind(pilot);const local=()=>{const p=pilot.model?.snapshot().players[c.myPlayerId];return p?{tick:pilot.model.tick,state:p.state,frame:p.stateFrame,grounded:p.isGrounded,x:p.x,y:p.y,vy:p.vy,move:p.currentMoveId}:null;};pilot.prepare=(sample,dispatch,prepared)=>{const edge=Boolean(sample.pressed|sample.released),before=edge?local():null;return prepare(sample,dispatch,v=>{if(edge)w.pollingModel.push({at:performance.now(),phase:w.activeNeg?.phase,input:v,before,after:local()});prepared?.(v);});};
   const send=c.sendInput.bind(c);`);
const view='id:window.__smashDebug.client.myPlayerId,trials:window.negTrials';
if(!source.includes(view))throw Error('Diagnostic output target changed');
source=source.replace(view,'modelTrace:window.pollingModel,id:window.__smashDebug.client.myPlayerId,trials:window.negTrials');
const fixture=new Module(filename,module);fixture.filename=filename;fixture.paths=Module._nodeModulePaths(__dirname);fixture._compile(source,filename);

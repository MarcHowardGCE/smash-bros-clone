// Observational presentation/draw ordering in the unchanged full-main fixture.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const filename=path.join(__dirname,'canonical-negotiation.cjs');let source=fs.readFileSync(filename,'utf8');
const target='   const send=c.sendInput.bind(c);';
if(!source.includes(target))throw Error('Presentation probe target changed');
source=source.replace(target,`   w.presentationTrace=[];let lastPresented=null;const note=row=>{if(w.presentationTrace.length<10000)w.presentationTrace.push(row);};
   const renderer=w.__smashDebug.getRenderer(),draw=renderer.render.bind(renderer);renderer.render=(...args)=>{const begin=performance.now(),state=lastPresented;try{return draw(...args);}finally{note({kind:'draw',begin,end:performance.now(),state});}};
   const clientRender=c.renderTick.bind(c);c.renderTick=(...args)=>{const begin=performance.now();try{return clientRender(...args);}finally{note({kind:'clientRender',begin,end:performance.now()});}};
   const present=c.options.onRenderState;c.options.onRenderState=(s,id)=>{const begin=performance.now();present(s,id);const p=s.players.get(id);lastPresented=p?{state:p.state,frame:p.stateFrame,move:p.currentMoveId}:null;note({kind:'present',begin,end:performance.now(),state:lastPresented});};
   const send=c.sendInput.bind(c);`);
const view='id:window.__smashDebug.client.myPlayerId,trials:window.negTrials';if(!source.includes(view))throw Error('Probe output target changed');
source=source.replace(view,'presentationTrace:window.presentationTrace,id:window.__smashDebug.client.myPlayerId,trials:window.negTrials');
const fixture=new Module(filename,module);fixture.filename=filename;fixture.paths=Module._nodeModulePaths(__dirname);fixture._compile(source,filename);

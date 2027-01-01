// Deterministic reproduction: native DOM down/up in one callback between render polls.
// Use the normal full-main negotiation fixture and all its original acceptance gates.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const filename=path.join(__dirname,'canonical-negotiation.cjs');
let source=fs.readFileSync(filename,'utf8');
const old="setTimeout(()=>{row.releaseAt=performance.now();window.dispatchEvent(new KeyboardEvent('keyup',{code,bubbles:true}));},arm.holdMs??75);";
if(!source.includes(old))throw Error('Short-tap fixture injection target changed');
source=source.replace(old,"const release=()=>{row.releaseAt=performance.now();window.dispatchEvent(new KeyboardEvent('keyup',{code,bubbles:true}));};if(arm.phase==='resume'&&arm.action==='Move'){row.collapsedTapProbe=true;release();}else setTimeout(release,arm.holdMs??75);");
const fixture=new Module(filename,module);fixture.filename=filename;fixture.paths=Module._nodeModulePaths(__dirname);
fixture._compile(source,filename);

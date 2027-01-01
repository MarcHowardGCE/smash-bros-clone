const fs=require('fs'),path=require('path'),http=require('http'),crypto=require('crypto'),{createRequire}=require('module'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'../..'),out=path.resolve(root,process.env.ETH_DISPATCH_DRAIN_OUT??'test-results-canonical-dispatch-drain');
if(!out.startsWith(root+path.sep)||fs.existsSync(out))throw Error('Use a fresh repository-local diagnostic output');
const specifier=file=>{const rel=path.relative(out,path.join(root,file)).split(path.sep).join('/');return rel.startsWith('.')?rel:'./'+rel;};
const clientModule=specifier('apps/client/node_modules/socket.io-client/build/esm/index.js'),codecModule=specifier('apps/client/node_modules/@msgpack/msgpack/dist.esm/index.mjs');
(async()=>{fs.mkdirSync(out);const requireClient=createRequire(root+'/apps/client/package.json'),requireServer=createRequire(root+'/apps/server/package.json'),{Server}=requireServer('socket.io'),{decode}=requireClient('@msgpack/msgpack'),{chromium}=requireClient('@playwright/test'),vite=await import(pathToFileURL(requireClient.resolve('vite')));
 const entry=out+'/entry.ts';fs.writeFileSync(entry,`
import {io} from ${JSON.stringify(clientModule)};
import {encode} from ${JSON.stringify(codecModule)};
const wall=()=>performance.timeOrigin+performance.now();
(window as any).run=async(mode:string)=>{const socket=io(location.origin,{transports:['websocket'],forceNew:true});await new Promise<void>((resolve,reject)=>{socket.once('connect',()=>resolve());socket.once('connect_error',reject);});
 const payload={version:2,epoch:'binary-drain-fixture',playerId:'a',tick:100,seq:99,input:{playerId:'a',tick:100,seq:99,held:16,pressed:16,released:0}},result:any={mode,sentAt:wall()};
 const ack=new Promise<any>((resolve,reject)=>socket.timeout(2000).emit('canonical:input',encode(payload),(error:any,value:any)=>error?reject(error):resolve(value)));
 const work=()=>{result.workStart=wall();const begin=performance.now();while(performance.now()-begin<300){}result.workEnd=wall();};
 if(mode==='yield')queueMicrotask(work);else work();
 result.receipt=await ack;socket.disconnect();return result;
};
`,'utf8');
 await (vite.build??vite.default.build)({configFile:false,envDir:false,publicDir:false,root,logLevel:'warn',build:{outDir:out+'/bundle',emptyOutDir:true,lib:{entry,formats:['es'],fileName:()=> 'entry.js'}}});
 const receipts=[],server=http.createServer((req,res)=>{if(req.url==='/entry.js'){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(out+'/bundle/entry.js'));}else{res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/entry.js"></script>');}}),io=new Server(server);
 io.on('connection',s=>s.on('canonical:input',(bytes,ack)=>{const packet=decode(bytes),row={receivedAt:performance.timeOrigin+performance.now(),hash:crypto.createHash('sha256').update(bytes).digest('hex'),tick:packet.tick,seq:packet.seq};receipts.push(row);ack(row);}));
 let browser;try{await new Promise(r=>server.listen(0,'127.0.0.1',r));browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>typeof window.run==='function');const results=[];for(const mode of ['sync','yield'])results.push(await page.evaluate(mode=>window.run(mode),mode));
 const sync=results[0],yielded=results[1],report={platform:process.platform,node:process.version,browser:browser.version(),transportOnly:true,method:'Real Socket.IO binary attachment drain under a controlled 300ms browser task. Transport diagnostic, not a game input/scanout latency measurement.',results,receipts,passed:sync.receipt.receivedAt>=sync.workEnd-5&&yielded.receipt.receivedAt<yielded.workEnd-200&&receipts.length===2&&sync.receipt.hash===yielded.receipt.hash&&results.every(r=>r.receipt.tick===100&&r.receipt.seq===99)};fs.writeFileSync(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(!report.passed)process.exitCode=1;
 }finally{await browser?.close();await new Promise(r=>io.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

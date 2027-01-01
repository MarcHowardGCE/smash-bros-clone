const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),base=path.resolve(root,process.env.ETH_STARTUP_FIX_OUT??'test-results-linux-startup-fix-2026-12-03');
if(process.platform!=='linux'||!base.startsWith(root+path.sep)||fs.existsSync(base))throw Error('Linux and fresh output directory required');
fs.mkdirSync(path.join(base,'logs'),{recursive:true});
const manifest=JSON.parse(fs.readFileSync(path.join(root,'qualification-source.json'))),hash=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const verify=()=>Object.entries(manifest.sourceHashes).every(([p,h])=>hash(p)===h);
const report={date:new Date().toISOString(),productionChanged:false,sourceVerifiedBefore:verify(),source:manifest,jobs:[],toolOverlayHashes:Object.fromEntries(['run-linux-startup-fix.cjs','canonical-short-tap.cjs'].map(p=>[p,hash('scripts/bench/'+p)]))};
if(!report.sourceVerifiedBefore)throw Error('Candidate source mismatch');
function run(name,cmd,args,env={}){report.current=name;fs.writeFileSync(path.join(base,'report.json'),JSON.stringify(report,null,2));const fd=fs.openSync(path.join(base,'logs',name+'.log'),'w'),start=Date.now(),r=spawnSync(cmd,args,{cwd:root,env:{...process.env,SMASH_ENV_DIR:path.join(root,'empty-env'),SKIP_ASSETPACK:'1',ETH_MAIN_COMBAT:'0',ETH_LATE_TICKS:'12',...env},stdio:['ignore',fd,fd],timeout:900000});fs.closeSync(fd);const result={name,status:r.status,error:r.error?.message,elapsedMs:Date.now()-start};report.jobs.push(result);console.log(JSON.stringify(result));return r.status===0;}
const node=(name,script,env)=>run(name,process.execPath,['scripts/bench/'+script],env);
if(run('build','pnpm',['build'])){
 run('engine-tests','pnpm',['--filter','@smash/engine','exec','vitest','run','--maxWorkers=4','--minWorkers=1']);
 run('server-canonical','pnpm',['--filter','@smash/server','exec','vitest','run','src/createApp.canonical.test.ts','--maxWorkers=1','--minWorkers=1']);
 run('client-tests','pnpm',['--filter','@smash/client','exec','vitest','run','--maxWorkers=4','--minWorkers=1']);
 node('startup-a','startup-response.cjs',{ETH_STARTUP_OUT:path.join(base,'startup-a')});
 for(const seats of [2,4])node('main-'+seats+'p','canonical-negotiation.cjs',{ETH_MAIN_SEATS:String(seats),ETH_NEG_READY_DELAY:'1',ETH_NEGOTIATION_OUT:path.join(base,'main-'+seats+'p')});
 node('short-tap-4p','canonical-short-tap.cjs',{ETH_MAIN_SEATS:'4',ETH_NEG_READY_DELAY:'1',ETH_NEGOTIATION_OUT:path.join(base,'short-tap-4p')});
 node('startup-b','startup-response.cjs',{ETH_STARTUP_OUT:path.join(base,'startup-b')});
 node('warm-4p','roster-response.cjs',{ETH_RESPONSE_OUT:path.join(base,'warm-4p'),ETH_RESPONSE_MODES:'local,online',ETH_RESPONSE_SEATS:'4',ETH_RESPONSE_SEEDS:'83,86',ETH_RESPONSE_PREUPLOAD:'1',ETH_RESPONSE_RECEIPT_CLOCK:'1',ETH_RESPONSE_TRACE:'0',ETH_RESPONSE_ARRIVAL_TRACE:'1'});
}
report.sourceVerifiedAfter=verify();report.current=null;report.passed=report.sourceVerifiedBefore&&report.sourceVerifiedAfter&&report.jobs.length===10&&report.jobs.every(j=>j.status===0);fs.writeFileSync(path.join(base,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,out:base}));if(!report.passed)process.exitCode=1;

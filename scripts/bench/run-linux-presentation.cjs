const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),base=path.resolve(root,process.env.ETH_PRESENTATION_OUT??'test-results-linux-presentation-2026-12-03');
if(process.platform!=='linux'||!base.startsWith(root+path.sep)||fs.existsSync(base))throw Error('Linux and a fresh repository-local output directory required');
fs.mkdirSync(path.join(base,'logs'),{recursive:true});
const manifest=JSON.parse(fs.readFileSync(path.join(root,'qualification-source.json'))),hash=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const verify=()=>Object.entries(manifest.sourceHashes).every(([p,h])=>hash(p)===h);
const report={date:new Date().toISOString(),productionChanged:false,source:manifest,sourceVerifiedBefore:verify(),jobs:[],driverHash:hash('scripts/bench/run-linux-presentation.cjs')};
if(!report.sourceVerifiedBefore)throw Error('Candidate source mismatch');
function run(name,command,args,env={}){
 report.current=name;fs.writeFileSync(path.join(base,'report.json'),JSON.stringify(report,null,2));
 const fd=fs.openSync(path.join(base,'logs',name+'.log'),'w'),start=Date.now();
 const r=spawnSync(command,args,{cwd:root,env:{...process.env,SMASH_ENV_DIR:path.join(root,'empty-env'),SKIP_ASSETPACK:'1',ETH_MAIN_COMBAT:'0',ETH_LATE_TICKS:'12',...env},stdio:['ignore',fd,fd],timeout:900000});fs.closeSync(fd);
 const result={name,status:r.status,error:r.error?.message,elapsedMs:Date.now()-start};report.jobs.push(result);console.log(JSON.stringify(result));return r.status===0;
}
const node=(name,file,env)=>run(name,process.execPath,['scripts/bench/'+file],env);
if(run('build','pnpm',['build'])){
 run('client-tests','pnpm',['--filter','@smash/client','exec','vitest','run','--maxWorkers=4','--minWorkers=1']);
 node('startup-a','startup-response.cjs',{ETH_STARTUP_OUT:path.join(base,'startup-a')});
 for(const seats of [2,4])node('main-'+seats+'p','canonical-negotiation.cjs',{ETH_MAIN_SEATS:String(seats),ETH_NEG_READY_DELAY:'1',ETH_NEGOTIATION_OUT:path.join(base,'main-'+seats+'p')});
 node('short-tap-4p','canonical-short-tap.cjs',{ETH_MAIN_SEATS:'4',ETH_NEG_READY_DELAY:'1',ETH_NEGOTIATION_OUT:path.join(base,'short-tap-4p')});
 node('startup-b','startup-response.cjs',{ETH_STARTUP_OUT:path.join(base,'startup-b')});
 node('draw-trace-4p','canonical-presentation-probe.cjs',{ETH_MAIN_SEATS:'4',ETH_NEG_READY_DELAY:'1',ETH_NEGOTIATION_OUT:path.join(base,'draw-trace-4p')});
}
report.sourceVerifiedAfter=verify();report.current=null;report.passed=report.sourceVerifiedAfter&&report.jobs.length===8&&report.jobs.every(j=>j.status===0);fs.writeFileSync(path.join(base,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,out:base}));if(!report.passed)process.exitCode=1;

const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'../..'),base=path.join(root,process.env.ETH_BUDGET_OUT??'test-results-linux-authority-budget-2026-12-03');
if(process.platform!=='linux'||!base.startsWith(root+path.sep)||fs.existsSync(base))throw Error('Fresh repository-local Linux output required');fs.mkdirSync(base,{recursive:true});
const source=JSON.parse(fs.readFileSync(path.join(root,'qualification-source.json'))),verify=()=>Object.entries(source.sourceHashes).every(([p,h])=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')===h);
const report={productionChanged:false,source,sourceVerifiedBefore:verify(),jobs:[]};if(!report.sourceVerifiedBefore)throw Error('Source mismatch');
function run(name,cmd,args,env={}){const fd=fs.openSync(path.join(base,name+'.log'),'w'),start=Date.now(),r=spawnSync(cmd,args,{cwd:root,env:{...process.env,SMASH_ENV_DIR:root+'/empty-env',SKIP_ASSETPACK:'1',ETH_LATE_TICKS:'12',...env},stdio:['ignore',fd,fd],timeout:600000});fs.closeSync(fd);report.jobs.push({name,status:r.status,error:r.error?.message,elapsedMs:Date.now()-start});fs.writeFileSync(base+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report.jobs.at(-1)));}
run('build','pnpm',['build']);
if(report.jobs[0].status===0){
 run('client-tests','pnpm',['--filter','@smash/client','exec','vitest','run','--maxWorkers=4','--minWorkers=1']);
 for(const c of [{name:'4p-control',scale:0},{name:'half83-a',scale:.5},{name:'half83-b',scale:.5}])run(c.name,process.execPath,['scripts/bench/canonical-main-scene.cjs'],{ETH_MAIN_OUT:base+'/'+c.name,ETH_MAIN_SEATS:'4',ETH_MAIN_COMBAT:'1',ETH_MAIN_SUSTAINED:'1',ETH_SUSTAINED_ROUNDS:'1',ETH_MAIN_JITTER:c.scale?'1':'0',ETH_JITTER_SCALE:String(c.scale),ETH_MAIN_JITTER_SEED:'83',ETH_PACKET_DELAY:'1',ETH_MAIN_UPLINKS:'80,20,20,20',ETH_HITLAG_INPUTS:'1',ETH_AVAILABLE_HITLAG_GATE:'1',ETH_FOUR_ACTIVE:'1'});
 run('response-4p',process.execPath,['scripts/bench/canonical-negotiation.cjs'],{ETH_MAIN_SEATS:'4',ETH_NEG_READY_DELAY:'1',ETH_NEGOTIATION_OUT:base+'/response-4p'});
 run('startup',process.execPath,['scripts/bench/startup-response.cjs'],{ETH_STARTUP_OUT:base+'/startup'});
}
report.sourceVerifiedAfter=verify();report.passed=report.sourceVerifiedAfter&&report.jobs.length===7&&report.jobs.every(j=>j.status===0);fs.writeFileSync(base+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed}));if(!report.passed)process.exitCode=1;

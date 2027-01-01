const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),base=path.resolve(root,process.env.ETH_LINUX_OUT??'test-results-linux-canonical-2026-12-03');
if(process.platform!=='linux'||!base.startsWith(root+path.sep)||fs.existsSync(base))throw Error('Use Linux and a fresh repository-local qualification directory');
fs.mkdirSync(path.join(base,'logs'),{recursive:true});const manifest=JSON.parse(fs.readFileSync(path.join(root,'qualification-source.json'))),hash=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const report={date:new Date().toISOString(),productionChanged:false,platform:process.platform,node:process.version,kernel:os.release(),cpus:os.availableParallelism(),source:manifest,sourceVerified:Object.entries(manifest.sourceHashes).every(([p,h])=>hash(p)===h),jobs:[]};
if(!report.sourceVerified)throw Error('Snapshot source mismatch');
const save=()=>fs.writeFileSync(path.join(base,'qualification.json'),JSON.stringify(report,null,2));
function run(name,cmd,args,env={},browser=false){if(browser&&report.browserUnavailable){report.jobs.push({name,skipped:true,reason:'Linux Chrome/WebGL unavailable'});save();return;}report.current=name;save();const log=path.join(base,'logs',name+'.log'),fd=fs.openSync(log,'w'),start=Date.now(),p=spawnSync(cmd,args,{cwd:root,env:{...process.env,SMASH_ENV_DIR:path.join(root,'empty-env'),SKIP_ASSETPACK:'1',ETH_MAIN_COMBAT:'0',ETH_LATE_TICKS:'12',...env},stdio:['ignore',fd,fd],timeout:3600000});fs.closeSync(fd);const result={name,status:p.status,signal:p.signal,error:p.error?.message,elapsedMs:Date.now()-start,log:path.relative(root,log)};report.jobs.push(result);console.log(JSON.stringify(result));save();return result;}
const node=(name,script,env={},browser=true)=>run(name,process.execPath,['scripts/bench/'+script],env,browser);
const smoke=run('browser',process.execPath,['scripts/bench/linux-browser-smoke.cjs',path.join(base,'browser.json')]);report.browserUnavailable=smoke.status!==0;
const build=run('build','pnpm',['build']);
if(build.status===0){
for(const pkg of ['engine','server','client'])run('tests-'+pkg,'pnpm',['--filter','@smash/'+pkg,'exec','vitest','run','--maxWorkers='+(pkg==='server'?1:4),'--minWorkers=1']);
run('os-determinism',process.execPath,['scripts/bench/canonical-os-determinism.cjs',path.join(base,'os-determinism.json')]);
run('cadence',process.execPath,['scripts/bench/linux-canonical-cadence.cjs',path.join(base,'cadence.json')]);
node('browser-determinism','simulation-cross-runtime.cjs',{},true);
for(const seats of [2,4])node('main-'+seats+'p','canonical-negotiation.cjs',{ETH_MAIN_SEATS:String(seats),ETH_NEG_READY_DELAY:'1',ETH_NEGOTIATION_OUT:path.join(base,'main-'+seats+'p')});
node('startup','startup-response.cjs',{ETH_STARTUP_OUT:path.join(base,'startup')});
node('roster','roster-response.cjs',{ETH_RESPONSE_OUT:path.join(base,'roster'),ETH_RESPONSE_MODES:'local,online',ETH_RESPONSE_SEATS:'2,3,4',ETH_RESPONSE_SEEDS:'17,83,211,84',ETH_RESPONSE_PREUPLOAD:'1',ETH_RESPONSE_RECEIPT_CLOCK:'1',ETH_RESPONSE_TRACE:'0',ETH_RESPONSE_ARRIVAL_TRACE:'0'});
node('slow-seat','roster-response.cjs',{ETH_RESPONSE_OUT:path.join(base,'slow-seat'),ETH_RESPONSE_MODES:'online',ETH_RESPONSE_SEATS:'4',ETH_RESPONSE_SEEDS:'86',ETH_RESPONSE_PREUPLOAD:'1',ETH_RESPONSE_RECEIPT_CLOCK:'1',ETH_RESPONSE_TRACE:'0',ETH_RESPONSE_ARRIVAL_TRACE:'0'});
for(const seats of [2,4])node('combat-'+seats+'p','canonical-main-scene.cjs',{ETH_MAIN_OUT:path.join(base,'combat-'+seats+'p'),ETH_MAIN_COMBAT:'1',ETH_MAIN_SUSTAINED:'1',ETH_SUSTAINED_ROUNDS:'1',ETH_MAIN_JITTER:'1',ETH_MAIN_JITTER_SEED:'84',ETH_PACKET_DELAY:'1',ETH_MAIN_SEATS:String(seats),ETH_MAIN_UPLINKS:seats===2?'20,80':'80,20,20,20',ETH_HITLAG_INPUTS:'1'});
}
report.sourceVerifiedAfter=Object.entries(manifest.sourceHashes).every(([p,h])=>hash(p)===h);report.current=null;report.passed=report.sourceVerifiedAfter&&report.jobs.every(j=>j.status===0&&!j.skipped);save();console.log(JSON.stringify({passed:report.passed,jobs:report.jobs.length,out:base}));if(!report.passed)process.exitCode=1;

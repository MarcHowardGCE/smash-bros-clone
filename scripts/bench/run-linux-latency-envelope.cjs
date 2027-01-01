const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'../..'),base=path.join(root,process.env.ETH_ENVELOPE_OUT??'test-results-linux-latency-envelope-2026-12-03');
if(process.platform!=='linux'||!base.startsWith(root+path.sep)||fs.existsSync(base))throw Error('Fresh repository-local Linux output required');fs.mkdirSync(base,{recursive:true});
const source=JSON.parse(fs.readFileSync(path.join(root,'qualification-source.json'))),verify=()=>Object.entries(source.sourceHashes).every(([p,h])=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')===h);
const report={productionChanged:false,runtimeChanged:false,source,sourceVerifiedBefore:verify(),jobs:[]};if(!report.sourceVerifiedBefore)throw Error('Source mismatch');
function run(name,cmd,args,env={}){const fd=fs.openSync(path.join(base,name+'.log'),'w'),start=Date.now(),r=spawnSync(cmd,args,{cwd:root,env:{...process.env,SMASH_ENV_DIR:root+'/empty-env',SKIP_ASSETPACK:'1',ETH_LATE_TICKS:'12',...env},stdio:['ignore',fd,fd],timeout:600000});fs.closeSync(fd);const job={name,status:r.status,error:r.error?.message,elapsedMs:Date.now()-start};report.jobs.push(job);fs.writeFileSync(base+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(job));return job;}
run('build','pnpm',['build']);
if(report.jobs[0].status===0)run('client-tests','pnpm',['--filter','@smash/client','exec','vitest','run','--maxWorkers=4','--minWorkers=1']);
const cases=[{name:'2p-control',seats:2,seed:84,scale:0},{name:'4p-control',seats:4,seed:84,scale:0},{name:'4p-quarter-seed17',seats:4,seed:17,scale:.25},{name:'4p-half-seed83',seats:4,seed:83,scale:.5},{name:'4p-full-seed86',seats:4,seed:86,scale:1}];
if(report.jobs[0].status===0)for(const c of cases){
 run(c.name,process.execPath,['scripts/bench/canonical-main-scene.cjs'],{ETH_MAIN_OUT:base+'/'+c.name,ETH_MAIN_SEATS:String(c.seats),ETH_MAIN_COMBAT:'1',ETH_MAIN_SUSTAINED:'1',ETH_SUSTAINED_ROUNDS:'1',ETH_MAIN_JITTER:c.scale?'1':'0',ETH_JITTER_SCALE:String(c.scale),ETH_MAIN_JITTER_SEED:String(c.seed),ETH_PACKET_DELAY:'1',ETH_MAIN_UPLINKS:c.seats===2?'20,80':'80,20,20,20',ETH_HITLAG_INPUTS:'1',ETH_AVAILABLE_HITLAG_GATE:'1',ETH_FOUR_ACTIVE:c.seats===4?'1':'0'});
 const f=base+'/'+c.name+'/report.json';if(c.seats===4&&(!fs.existsSync(f)||!JSON.parse(fs.readFileSync(f)).combat?.fourActive)){report.fixtureBlocked=c.name;break;}
}
report.sourceVerifiedAfter=verify();report.passed=report.sourceVerifiedAfter&&report.jobs.length===7&&report.jobs.every(j=>j.status===0);fs.writeFileSync(base+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,fixtureBlocked:report.fixtureBlocked}));if(!report.passed)process.exitCode=1;

const {test}=require('node:test'),assert=require('node:assert/strict'),{launchOptions,requireHardware,launchBenchBrowser}=require('./browser-graphics.cjs');
test('default retains original launch settings',()=>assert.deepEqual(launchOptions({}),{channel:'chrome',headless:true}));
test('unknown mode and missing display fail closed',()=>{assert.throws(()=>launchOptions({ETH_BENCH_GRAPHICS:'gpu'}));assert.throws(()=>launchOptions({ETH_BENCH_GRAPHICS:'wsl-d3d12'}));});
test('WSL mode exposes only explicit diagnostic launch settings',()=>{const o=launchOptions({ETH_BENCH_GRAPHICS:'wsl-d3d12',DISPLAY:':99'});assert.equal(o.headless,false);assert.equal(o.env.GALLIUM_DRIVER,'d3d12');assert.ok(o.args.includes('--use-angle=gl-egl'));});
const hw={webgl2:true,renderer:'ANGLE (Microsoft, D3D12 (NVIDIA GeForce RTX 5080), OpenGL ES 3.1)',devices:[],features:{gpu_compositing:'enabled'}};
test('actual hardware renderer passes',()=>assert.doesNotThrow(()=>requireHardware(hw)));
for(const renderer of ['SwiftShader','llvmpipe','softpipe','Subzero',''])test('reject software or absent renderer '+renderer,()=>assert.throws(()=>requireHardware({...hw,renderer})));
test('device visibility alone is insufficient',()=>{assert.throws(()=>requireHardware({...hw,webgl2:false}));assert.throws(()=>requireHardware({...hw,features:{gpu_compositing:'disabled_software'}}));});
test('failed graphics proof closes browser before workload',async()=>{let closed=false;const b={newBrowserCDPSession:async()=>{throw Error('CDP failed');},close:async()=>{closed=true;}};await assert.rejects(launchBenchBrowser({launch:async()=>b},{}));assert.equal(closed,true);});

test('headless GPU control is explicit and records ordinary launch settings',()=>{const env={ETH_BENCH_GRAPHICS:'wsl-d3d12',DISPLAY:':99'};assert.equal(launchOptions(env).headless,false);assert.equal(launchOptions({...env,ETH_BENCH_HEADLESS:'1'}).headless,true);assert.throws(()=>launchOptions({...env,ETH_BENCH_HEADLESS:'maybe'}));});

// Benchmark-only graphics selection. Never changes production browser settings.
function launchOptions(env=process.env){
 const mode=env.ETH_BENCH_GRAPHICS??'default';
 if(!['default','wsl-d3d12','native-display'].includes(mode))throw Error('Invalid ETH_BENCH_GRAPHICS');
 if(mode==='default')return {channel:'chrome',headless:true};
 if(mode==='native-display')return {channel:'chrome',headless:false,args:['--force-device-scale-factor=1','--window-size=1320,820']};
 if(!env.DISPLAY)throw Error('wsl-d3d12 requires DISPLAY');
 if(env.ETH_BENCH_HEADLESS!==undefined&&!['0','1'].includes(env.ETH_BENCH_HEADLESS))throw Error('Invalid ETH_BENCH_HEADLESS');
 return {channel:'chrome',headless:env.ETH_BENCH_HEADLESS==='1',args:['--use-gl=angle','--use-angle=gl-egl','--enable-gpu','--ignore-gpu-blocklist','--disable-gpu-sandbox'],env:{...env,LD_LIBRARY_PATH:'/usr/lib/wsl/lib'+(env.LD_LIBRARY_PATH?':'+env.LD_LIBRARY_PATH:''),GALLIUM_DRIVER:'d3d12',LIBGL_ALWAYS_SOFTWARE:'1'}};
}
function requireHardware(info){
 const text=[info.renderer,...(info.devices??[]).map(d=>d.deviceString)].join(' ');
 if(!info.webgl2||!info.renderer||/swiftshader|llvmpipe|softpipe|software|subzero/i.test(text)||!/D3D12.*NVIDIA|D3D12.*AMD|D3D12.*Intel/i.test(info.renderer)||info.features?.gpu_compositing!=='enabled')throw Error('Hardware graphics gate failed: '+JSON.stringify(info));
}
async function launchBenchBrowser(chromium,env=process.env){
 const mode=env.ETH_BENCH_GRAPHICS??'default',options=launchOptions(env),browser=await chromium.launch(options);
 try{
 const cdp=await browser.newBrowserCDPSession(),system=await cdp.send('SystemInfo.getInfo');await cdp.detach();
 const page=await browser.newPage(mode==='native-display'?{viewport:null}:{});let gl;try{gl=await page.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl2');if(!g)return {webgl2:false};const e=g.getExtension('WEBGL_debug_renderer_info');return {webgl2:true,renderer:e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER)};});}finally{await page.close();}
 browser.benchmarkGraphics={mode,headless:options.headless,...gl,devices:system.gpu.devices,features:system.gpu.featureStatus,display:system.gpu.auxAttributes.displayType,browser:browser.version(),platform:process.platform,scanoutMeasured:false};
 if(mode==='wsl-d3d12')requireHardware(browser.benchmarkGraphics);
 if(mode==='native-display')require('./native-display.cjs').requireNativeHardware(browser.benchmarkGraphics);
 return browser;
 }catch(e){await browser.close();throw e;}
}
module.exports={launchOptions,requireHardware,launchBenchBrowser};

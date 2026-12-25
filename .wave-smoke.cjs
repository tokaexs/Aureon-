const { chromium } = require('C:/Users/priya/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const assert = require('node:assert/strict');
(async () => {
 const browser = await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
 try {
 const page = await browser.newPage({viewport:{width:1440,height:900}});
 const errors = [];
 page.on('pageerror', e => errors.push(e.message));
 await page.goto('http://127.0.0.1:5186', {waitUntil:'networkidle', timeout:90000});
 const title = await page.title();
 console.log(title, (await page.locator('body').innerText()).slice(0,100));
 await page.evaluate(() => { const el=document.createElement('input'); el.type='file'; el.id='test-track'; el.hidden=true; document.body.append(el); });
 await page.locator('#test-track').setInputFiles('C:/Users/priya/Downloads/Video-4504.mp4');
 await page.evaluate(async () => {
 const {useCleflyricStore:store}=await import('/src/store/useCleflyricStore.ts');
 const {syncPlaybackClock}=await import('/src/utils/playbackClock.ts');
 const {audioEngine}=await import('/src/utils/audioAnalyser.ts');
 const el = document.querySelector('main');
 let fiber=el[Object.keys(el).find(key=>key.startsWith('__reactFiber'))];
 while(fiber && !fiber.memoizedProps?.client?.setQueryData) fiber=fiber.return;
 const client=fiber.memoizedProps.client;
 const track={id:'wave-preview',title:'Reference clip',artist:'Layout fixture',album:'Preview',durationMs:20560,albumArtUrl:''};
 const settings=store.getState().settings;
 const lines=['Quiet silver folds','under the sleeping sky','लहर उठे फिर लहर उठे','Catch the light again','लहर उठे फिर लहर उठे'].map((text,i)=>({text,timeMs:i*3800}));
 client.setQueryData(['lyrics',track.id,track.title,track.artist,settings.enableLicensedLyrics,settings.lyricsProviderUrl],{trackId:track.id,title:track.title,artist:track.artist,isSynced:true,lines});
 const context=new AudioContext();
 const buffer=await context.decodeAudioData(await document.querySelector('#test-track').files[0].arrayBuffer());
 const source=context.createBufferSource();
 source.buffer=buffer;
 const out=context.createMediaStreamDestination();
 source.connect(out);
 audioEngine.attachStream(out.stream,'system-audio');
 await context.resume();
 source.start();
 window.inspection={store, syncPlaybackClock};
 store.setState({visualizer:'constellation-wave',route:'now-playing',beatSync:true,playback:{...store.getState().playback,track,isPlaying:true,progressMs:0,hasActiveDevice:true}});
 syncPlaybackClock({trackId:track.id,isPlaying:true,durationMs:20560,progressMs:0,forceSnap:true});
 });
 const words = page.locator('span[dir="auto"]:visible');
 await words.first().waitFor();
 const samples=[];
 for(let i=0;i<9;i++){
 await page.waitForTimeout(1300);
 samples.push(await words.allTextContents());
 }
 console.log('Bilingual trail',samples.at(-1));
 assert(samples.flat().some(text=>/\p{Script=Devanagari}/u.test(text)));
 assert(samples.some(list=>list.length===8));
 await page.setViewportSize({width:850,height:620});
 await page.evaluate(()=>{ const {store}=window.inspection;store.setState({route:'lyrics',settings:{...store.getState().settings,reducedMotion:true,performanceMode:'low'}});});
 await page.waitForTimeout(500);
 const boxes=await words.evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();return {text:el.textContent,inside:r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top&&r.bottom<=p.bottom};}));
 assert(boxes.length>=6 && boxes.every(x=>x.inside),JSON.stringify(boxes));
 console.log('Resized Lyrics view',boxes,'Runtime errors', errors);
 assert.equal(errors.length,0);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

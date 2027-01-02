// README picture of the Related tab (docs/related.png). DATA=<the same empty --data folder>. Needs an EMPTY --data desk.  BASE=… CHROME=… PW=… OUT=<docs folder> node demo.mjs
import { readFileSync } from 'node:fs'; const { chromium } = await import(process.env.PW); const B=process.env.BASE, OUT=process.env.OUT, here=new URL('.',import.meta.url).pathname;
const b=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']});
const api=async(k,j,m='POST')=>(await fetch(B+'/api/'+k,{method:m,body:JSON.stringify(j)})).json();
const q=await b.newPage(); await q.goto('file://'+here+'paper.html'); const pdf=await q.pdf({preferCSSPageSize:true,printBackground:true}); await q.close();
const up=await (await fetch(B+'/api/upload',{method:'POST',body:pdf})).json();
const file=async t=>{ const g=await b.newPage(); await g.setContent(`<h1>${t}</h1>`); const f=await g.pdf(); await g.close(); return (await (await fetch(B+'/api/upload',{method:'POST',body:f})).json()).upload; };
const P=async(title,authors,year,added,status,tags,o={})=>api('paper',{meta:{title,authors,year,added,status,...o.meta},upload:o.upload||await file(title)}).then(async r=>{ await api('paper',{key:r.key,meta:{status,added}},'PUT'); for(const t of tags) await api('tag/papers',{name:t.replace('*',''),keys:[r.key],first:t.endsWith('*')}); return r.key; });
await P('Ant Colony System: A Cooperative Learning Approach to the Traveling Salesman Problem','Dorigo, M.; Gambardella, L.',1997,'2026-12-03','to-read',['swarms','path planning']);
await P('A New Approach to Linear Filtering and Prediction Problems','Kalman, R.',1960,'2026-12-05','to-read',['state estimation']);
await P('A Formal Basis for the Heuristic Determination of Minimum Cost Paths','Hart, P.; Nilsson, N.; Raphael, B.',1968,'2026-12-07','to-read',['path planning']);
await P('A Frontier-Based Approach for Autonomous Exploration','Yamauchi, B.',1997,'2026-12-08','reading',['exploration','mapping']);
await P('Flocks, Herds, and Schools: A Distributed Behavioral Model','Reynolds, C.',1987,'2026-12-09','read',['swarms']);
await P('Real-Time Obstacle Avoidance for Manipulators and Mobile Robots','Khatib, O.',1986,'2026-12-10','read',['obstacle avoidance','control']);
const K=await P('Following Walls Home: Search with Very Small Flying Robots','Sample, A.; Example, B.',2026,'2026-12-12','reading',['tiny drones','exploration','wall following','odometry*','signal strength*'],{upload:up.upload});
const cx=await b.newContext({viewport:{width:1360,height:850},deviceScaleFactor:1.5,colorScheme:'dark'}),p=await cx.newPage(); p.setDefaultTimeout(9000); p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto(B+`/#/paper/${K}?page=1`); await p.waitForSelector('.pg canvas'); await p.waitForTimeout(900); await p.getByRole('button',{name:'Got it'}).click().catch(()=>{});
const mark=async(from,to,sel,then)=>{ await p.evaluate(([from,to])=>{ // the page's text can be in any pieces, so match letters and ignore spaces
  const at=[]; let t=''; const w=document.createTreeWalker(document.querySelector('.pg .textLayer'),NodeFilter.SHOW_TEXT); while(w.nextNode()) [...w.currentNode.textContent].forEach((c,i)=>{ if(/\S/.test(c)){ t+=c; at.push([w.currentNode,i]); } });
  const f=from.replace(/\s/g,''), z=to.replace(/\s/g,''), a=t.indexOf(f), e=t.indexOf(z,a)+z.length-1; if(a<0||e<a) throw new Error('not found: '+from);
  at[a][0].parentElement.scrollIntoView({block:'center'}); const r=document.createRange(); r.setStart(...at[a]); r.setEnd(at[e][0],at[e][1]+1); getSelection().removeAllRanges(); getSelection().addRange(r); at[a][0].parentElement.dispatchEvent(new MouseEvent('mouseup',{bubbles:true})); },[from,to]); await p.waitForSelector('.selpop'); await p.click('.selpop '+sel); await then?.(); await p.waitForTimeout(500); };
await mark('Received signal','closer','[data-c=yellow]:not([data-note])');
await mark('range sensors saw','too early.','[data-ask]',async()=>{ await p.fill('#aq','Why does losing the wall make the drift worse?'); await p.keyboard.press('Enter'); });
const st=async()=>(await fetch(B+'/api/state')).json(); let s=await st(); const Q=s.questions[0]; console.log(Q.title,Q.page,Q.y);
const kid=async t=>(await api('question',{title:t,paper:K,page:1,y:Q.y,parent:Q.id,date:'2026-12-14'})).id;
const k1=await kid('What is odometry drift?'); await kid('Could an optical flow camera reduce it?'); await api('question',{id:k1,answer:'The small errors in each movement estimate add up, so the position slowly goes wrong.',status:'answered',date:'2026-12-14'},'PUT');
const y2=await p.evaluate(()=>{const g=document.querySelector('.pg').getBoundingClientRect(),x=document.querySelector('.hl i').getBoundingClientRect();return (x.top-g.top)/g.height;});
await api('question',{title:'How many readings are enough to smooth the signal?',paper:K,page:1,y:y2-.02,date:'2026-12-14'});
// Related tab: every paper in these lists is made up. They go in through the app's own saved copy, so the app itself marks, orders and draws them.
const have1=await P('Wall Following with Four Range Sensors on a Palm-Sized Robot','Placeholder, C.; Example, B.',2023,'2026-12-11','read',['wall following']);
const have2=await P('Finding the Start Again: Radio Beacons for Robots without Maps','Sample, A.; Specimen, D.',2024,'2026-12-11','to-read',['signal strength']);
const cs=(text,...why)=>({text,why}), HOW={
 'Wall Following with Four Range Sensors on a Palm-Sized Robot':{key:true,why:['method'],said:[cs('Our wall follower is the one of Placeholder and Example, with four range sensors and a shorter reaction time.','method')]},
 'Finding the Start Again: Radio Beacons for Robots without Maps':{key:false,why:['background'],said:[cs('Radio beacons have guided robots home before.','background')]},
 'Office Floors for Testing Robot Teams':{key:true,why:['method','results'],said:[cs('We use the 100 office layouts of Mockup to compare teams of different sizes.','method'),cs('On the same floors, Mockup reports 48% covered by two robots.','results')]},
 'How Little Memory Does a Searching Robot Need?':{key:false,why:['background'],said:[cs('A map of a whole building needs more memory than such a robot has.','background')]},
 'Drift in Short Indoor Flights, Measured Room by Room':{key:false,why:['background','results'],said:[cs('Drift grows fastest where there is no wall to follow.','background'),cs('Our drift is close to what they measured.','results')]},
 'When More Robots Stop Helping':{key:false,why:['results'],said:[cs('Each added robot helped less, as Template and Placeholder also found.','results')]}};
const SHORT={'Wall Following with Four Range Sensors on a Palm-Sized Robot':'A palm-sized robot can follow walls reliably with four range sensors and no camera.','Finding the Start Again: Radio Beacons for Robots without Maps':'Averaging a radio signal over a few readings is enough to lead a small robot back to its start.','Office Floors for Testing Robot Teams':'Offers 100 office floor plans, so that search methods for robot teams can be compared fairly.','How Little Memory Does a Searching Robot Need?':'Shows how far a robot can search a building when it remembers only a few places.','Drift in Short Indoor Flights, Measured Room by Room':'Measures how position errors build up on short flights in 40 rooms.'};
let n=0; const r=(title,authors,year,count)=>({id:'sample'+(++n),title,authors:authors.split('; '),year,venue:'',doi:'',arxiv:'',count,...HOW[title]});
const by=l=>l.sort((a,b)=>(b.key||0)-(a.key||0)||b.count-a.count);
const cites=by([r('Wall Following with Four Range Sensors on a Palm-Sized Robot','Placeholder, C.; Example, B.',2023,41),r('Finding the Start Again: Radio Beacons for Robots without Maps','Sample, A.; Specimen, D.',2024,18),
 r('How Little Memory Does a Searching Robot Need?','Specimen, D.; Mockup, E.; Draft, F.',2019,212),r('Drift in Short Indoor Flights, Measured Room by Room','Draft, F.; Sample, A.',2021,96),r('Office Floors for Testing Robot Teams','Mockup, E.',2020,57),r('When More Robots Stop Helping','Template, G.; Placeholder, C.',2022,33)]);
const citedBy=by([r('Small Robots that Share which Way They Went','Template, G.; Example, B.',2026,3),r('Following Walls past Open Doors','Draft, F.',2026,1)]);
const similar=[r('Searching a Dark House with Three Tiny Drones','Mockup, E.; Specimen, D.',2025,7),r('Home by Radio: Returning without a Map','Placeholder, C.',2024,12)];
const meta=(await (await fetch(B+'/api/state')).json()).papers.find(x=>x.id===K).meta;
const { mkdirSync, writeFileSync }=await import('node:fs'), dir=process.env.DATA+'/.cache/related'; mkdirSync(dir,{recursive:true});
const now=new Date(), at=new Date(now-now.getTimezoneOffset()*6e4).toISOString().slice(0,16);
writeFileSync(`${dir}/${K}.json`,JSON.stringify({found:true,v:2,short:Object.fromEntries([...cites,...citedBy,...similar].filter(x=>SHORT[x.title]).map(x=>[x.id,SHORT[x.title]])),id:'sample',at,failed:[],total:{cites:cites.length,citedBy:citedBy.length},cites,citedBy,similar,of:['doi','arxiv','title'].map(k=>String(meta[k]||''))}));
const shot=async(n,h,w,f)=>{ await p.goto('about:blank'); await p.goto(B+'/'+h); await p.waitForSelector(w); await p.waitForTimeout(1500); await f?.(); await p.waitForTimeout(300); await p.mouse.move(5,845); await p.screenshot({path:`${OUT}/${n}.png`}); };
await shot('related',`#/paper/${K}?page=1&tab=related`,'.rel .row',()=>p.evaluate(()=>{document.querySelector('#pages').scrollTop=170;}));
console.log(await p.innerText('#panel'));
await b.close();

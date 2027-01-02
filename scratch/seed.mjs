// reading time and an AI note, all made up: seed.mjs <base>
const B=process.argv[2], api=async(k,j,m='POST')=>(await fetch(B+'/api/'+k,{method:m,body:JSON.stringify(j)})).json(), s=await (await fetch(B+'/api/state')).json();
const K=s.papers.find(p=>/Following Walls/.test(p.meta.title)).id, Q=s.questions.find(q=>/losing the wall/.test(q.title)).id, all=s.papers.filter(p=>!p.book).map(p=>p.id); let n=0;
const day=i=>{const d=new Date();d.setUTCDate(d.getUTCDate()-i);return d.toISOString().slice(0,10);};
for(let i=1;i<150;i++) if((i*7919)%11<5) { const k=all[(i*31)%all.length]; await api('beat',{sid:'seed'+String(1000+n++),day:day(i),secs:400+(i*977)%4200,page:1,of:1,paper:k,pages:{1:200+(i*53)%400},...(i%4?{}:{question:Q})}); }
await api('note',{text:'---\nnote: paper\ntitle: Following walls instead of mapping\ntags: [exploration, radio beacon]\nprereqs: [odometry]\nread: full text\ndate: 2026-12-14\n---\n\n## In one line\nSmall robots can search a building by following walls and come home by radio signal, without a map.\n\n## Key points\n- Six robots covered 83% of the floor (Results).\n- Most failures came from drift where there was no wall.\n\n## Open questions\n- Does it work with open doors?\n',target:'paper',id:K,paper:K,addTags:false});
const d=await (await fetch(B+'/api/paper?key='+K)).json();
await api('paper',{key:K,body:d.body.replace(/## My notes\s*$/,'').trimEnd()+'\n\n## My notes\n\nThe robots never build a map, which is why the **radio signal** has to bring them home.\n',base:d.body},'PUT');
console.log(K);

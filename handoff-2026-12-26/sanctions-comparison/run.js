const fs=require('fs');const which=process.argv[2];const N=+process.argv[3];
const idx=fs.readFileSync('index.json','utf8');
globalThis.fetch=async u=>String(u).includes('sanctions-index')?new Response(idx,{headers:{'content-type':'application/json'}}):new Response('',{status:503});
const {screenSanctions}=require(`./${which}/sanctions.js`);const {sanctionsLists}=require(`./${which}/sanctions-lists.js`);
let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;const pick=a=>a[Math.floor(rnd()*a.length)];
const typo=w=>{const i=1+Math.floor(rnd()*(w.length-2)),k=Math.floor(rnd()*3);return k===0?w.slice(0,i)+w.slice(i+1):k===1?w.slice(0,i)+w[i+1]+w[i]+w.slice(i+2):w.slice(0,i)+pick('aeinorst'.split(''))+w.slice(i+1)};
const SW=[[/q/i,'k'],[/kh/i,'h'],[/ou/i,'u'],[/oo/i,'u'],[/ee/i,'i'],[/ei/i,'i'],[/ey/i,'i'],[/iy/i,'i'],[/y/i,'i'],[/dh/i,'d'],[/dj/i,'j'],[/sh/i,'ch'],[/(.)\1/i,'$1'],[/v/i,'w'],[/w/i,'v'],[/ks/i,'x'],[/x/i,'ks'],[/gh/i,'g'],[/c/i,'k'],[/k/i,'q'],[/z/i,'s'],[/a/i,'e'],[/u/i,'o'],[/i/i,'y'],[/ya/i,'ia'],[/yu/i,'iu']];
const tr=w=>{const o=SW.filter(([r])=>r.test(w.slice(1)));if(!o.length)return null;const [r,t]=pick(o);return w[0]+w.slice(1).replace(r,t)};
(async()=>{const l=await sanctionsLists();const P=l.parties;const out=[];const flip=n=>{const m=n.split(',');return m.length===2?m[1].trim()+' '+m[0].trim():n};
let i=0;while(i<N){const p=P[Math.floor(rnd()*P.length)];const n=flip(p.name).replace(/\s+/g,' ');const w=n.split(' ');if(w.length<2||w.length>5||!/^[\x20-\x7e]+$/.test(n))continue;i++;
const at=w.map((x,k)=>[x.replace(/[^A-Za-z]/g,'').length,k]).sort((a,b)=>b[0]-a[0]).slice(0,2).map(x=>x[1]);const kase=[['exact',n]];
if(w[at[0]].length>4){const a=[...w];a[at[0]]=typo(a[at[0]]);kase.push(['typo',a.join(' ')]);}
const a=[...w];const t=tr(a[at[0]]);if(t){a[at[0]]=t;kase.push(['translit1',a.join(' ')]);const t2=tr(a[at[1]]);if(t2){a[at[1]]=t2;kase.push(['translit2',a.join(' ')])}}
for(const [k,q] of kase){const r=await screenSanctions('',q);out.push([k,p.type,n,q,r.verdict])}}
fs.writeFileSync(which+'.json',JSON.stringify(out))})();

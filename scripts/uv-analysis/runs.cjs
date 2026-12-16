const {load}=require('./glbutil.cjs');
const [f]=process.argv.slice(2);const {j,acc}=load(f);
const mesh=j.meshes[j.nodes.find(n=>n.name==='fabric').mesh];
const W=2048;const occ=new Uint8Array(W*W);
mesh.primitives.forEach(p=>{if(j.materials[p.material].name!=='fabric_Mat')return;
const U=acc(p.attributes.TEXCOORD_0),I=acc(p.indices).map(x=>x[0]);
for(let t=0;t<I.length;t+=3){const T=[I[t],I[t+1],I[t+2]].map(i=>[U[i][0]*W,U[i][1]*W]);const xs=T.map(q=>q[0]),ys=T.map(q=>q[1]);
for(let y=Math.max(0,Math.floor(Math.min(...ys)));y<=Math.min(W-1,Math.ceil(Math.max(...ys)));y++)for(let x=Math.max(0,Math.floor(Math.min(...xs)));x<=Math.min(W-1,Math.ceil(Math.max(...xs)));x++){
 const e=(a,b)=>(b[0]-a[0])*(y+.5-a[1])-(b[1]-a[1])*(x+.5-a[0]);const w0=e(T[0],T[1]),w1=e(T[1],T[2]),w2=e(T[2],T[0]);
 if((w0>=0&&w1>=0&&w2>=0)||(w0<=0&&w1<=0&&w2<=0))occ[y*W+x]=1;}}});
const runs=(get)=>{const r=[];let s=-1;for(let i=0;i<=W;i++){const o=i<W&&get(i);if(o&&s<0)s=i;if(!o&&s>=0){if(i-s>4)r.push([+(s/W).toFixed(4),+(i/W).toFixed(4)]);s=-1;}}return r;};
const col=x=>runs(y=>occ[y*W+Math.round(x*W)]);const row=y=>runs(x=>occ[Math.round(y*W)*W+x]);
console.log(f);
for(const c of [0.45,0.5,0.55])console.log(' col',c,JSON.stringify(col(c)));
for(const r of [0.45,0.5,0.55])console.log(' row',r,JSON.stringify(row(r)));
// valance extents: rows near top/bottom, cols near left/right
for(const r of [0.06,0.94])console.log(' row',r,JSON.stringify(row(r)));
for(const c of [0.06,0.94])console.log(' col',c,JSON.stringify(col(c)));

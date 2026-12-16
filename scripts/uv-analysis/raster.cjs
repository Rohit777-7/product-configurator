const {load,png}=require('./glbutil.cjs');const fs=require('fs');
const [f,out]=process.argv.slice(2);const {j,acc}=load(f);
const mesh=j.meshes[j.nodes.find(n=>n.name==='fabric').mesh];
const W=512;const img=Buffer.alloc(W*W*3,255);
const sideCol={'+x':[230,40,40],'-x':[40,160,40],'+z':[40,40,230],'-z':[200,160,0]};
mesh.primitives.forEach(p=>{if(j.materials[p.material].name!=='fabric_Mat')return;
const P=acc(p.attributes.POSITION),U=acc(p.attributes.TEXCOORD_0),I=acc(p.indices).map(x=>x[0]);
let maxXZ=0;P.forEach(q=>maxXZ=Math.max(maxXZ,Math.abs(q[0]),Math.abs(q[2])));
const stats={};
for(let t=0;t<I.length;t+=3){const ids=[I[t],I[t+1],I[t+2]];const [A,B,C]=ids.map(i=>P[i]);
const u=[B[0]-A[0],B[1]-A[1],B[2]-A[2]],v=[C[0]-A[0],C[1]-A[1],C[2]-A[2]];const nn=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];const l=Math.hypot(...nn)||1;
const cen=[0,1,2].map(k=>(A[k]+B[k]+C[k])/3);
const side=Math.abs(cen[0])>Math.abs(cen[2])?(cen[0]>0?'+x':'-x'):(cen[2]>0?'+z':'-z');
const outer=Math.max(Math.abs(cen[0]),Math.abs(cen[2]))>0.93*maxXZ;
const vert=Math.abs(nn[1]/l)<0.25;
const kind=outer&&vert?'val':'roof';
let col=sideCol[side];if(kind==='val')col=col.map(c=>c*0.45|0);
const T=ids.map(i=>[U[i][0]*W,U[i][1]*W]);
const xs=T.map(q=>q[0]),ys=T.map(q=>q[1]);
for(let y=Math.max(0,Math.floor(Math.min(...ys)));y<=Math.min(W-1,Math.ceil(Math.max(...ys)));y++)for(let x=Math.max(0,Math.floor(Math.min(...xs)));x<=Math.min(W-1,Math.ceil(Math.max(...xs)));x++){
 const e=(a,b)=>(b[0]-a[0])*(y+.5-a[1])-(b[1]-a[1])*(x+.5-a[0]);const w0=e(T[0],T[1]),w1=e(T[1],T[2]),w2=e(T[2],T[0]);
 if((w0>=0&&w1>=0&&w2>=0)||(w0<=0&&w1<=0&&w2<=0)){const o=(y*W+x)*3;img[o]=col[0];img[o+1]=col[1];img[o+2]=col[2];}}
// tangent frame: solve dP/du, dP/dv
const du1=U[ids[1]][0]-U[ids[0]][0],dv1=U[ids[1]][1]-U[ids[0]][1],du2=U[ids[2]][0]-U[ids[0]][0],dv2=U[ids[2]][1]-U[ids[0]][1];const det=du1*dv2-du2*dv1;
const key=kind+side;const s=stats[key]||(stats[key]={n:0,Pu:[0,0,0],Pv:[0,0,0],umin:9,umax:-9,vmin:9,vmax:-9,ymin:9,ymax:-9,area:0});
if(Math.abs(det)>1e-9){const area=Math.abs(det);for(let k=0;k<3;k++){s.Pu[k]+=area*(u[k]*dv2-v[k]*dv1)/det;s.Pv[k]+=area*(-u[k]*du2+v[k]*du1)/det;}s.area+=area;}
s.n++;ids.forEach(i=>{s.umin=Math.min(s.umin,U[i][0]);s.umax=Math.max(s.umax,U[i][0]);s.vmin=Math.min(s.vmin,U[i][1]);s.vmax=Math.max(s.vmax,U[i][1]);s.ymin=Math.min(s.ymin,P[i][1]);s.ymax=Math.max(s.ymax,P[i][1]);});
}
console.log(f,'maxXZ',maxXZ.toFixed(3));
for(const k of Object.keys(stats).sort()){const s=stats[k];const n=k.endsWith('x')?[Math.sign(k.includes('+')?1:-1),0,0]:[0,0,k.includes('+')?1:-1];
 // viewer right = cross(-n, Y) = (n.z, 0, -n.x)
 const R=[n[2],0,-n[0]];const Pu=s.Pu.map(x=>x/s.area),Pv=s.Pv.map(x=>x/s.area);const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 console.log(k.padEnd(8),'n',s.n,'uv',[s.umin,s.umax,s.vmin,s.vmax].map(x=>x.toFixed(3)).join(' '),'y',s.ymin.toFixed(2),s.ymax.toFixed(2),'| u->right',dot(Pu,R).toFixed(2),'u->up',Pu[1].toFixed(2),'| v->right',dot(Pv,R).toFixed(2),'v->up',Pv[1].toFixed(2));}
fs.writeFileSync(out,png(W,W,img));});

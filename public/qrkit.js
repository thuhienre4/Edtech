/* QRKit — tạo và đọc mã QR, chạy offline, không cần thư viện ngoài */
(function(root){
'use strict';
/* ---------- Trường Galois GF(256) ---------- */
const EXP=new Uint8Array(512),LOG=new Uint8Array(256);
(function(){let x=1;for(let i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&0x100)x^=0x11D}for(let i=255;i<512;i++)EXP[i]=EXP[i-255]})();
const gmul=(a,b)=>(a&&b)?EXP[LOG[a]+LOG[b]]:0;
const gdiv=(a,b)=>a?EXP[(LOG[a]+255-LOG[b])%255]:0;

/* ---------- Bảng thông số ---------- */
const ECC_CW=[
 [-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
 [-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
 [-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
 [-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]];
const NBLK=[
 [-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
 [-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],
 [-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],
 [-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]];
const ECL_BITS=[1,0,3,2]; // L M Q H
function rawModules(v){let r=(16*v+128)*v+64;if(v>=2){const n=Math.floor(v/7)+2;r-=(25*n-10)*n-55;if(v>=7)r-=36}return r}
function dataCw(v,e){return Math.floor(rawModules(v)/8)-ECC_CW[e][v]*NBLK[e][v]}
function alignPos(v){if(v===1)return[];const n=Math.floor(v/7)+2,size=v*4+17,step=Math.floor((v*8+n*3+5)/(n*4-4))*2;const r=[6];for(let p=size-7;r.length<n;p-=step)r.splice(1,0,p);return r}
function formatWord(e,mask){const d=ECL_BITS[e]<<3|mask;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);return((d<<10)|r)^0x5412}
const FORMATS=[];for(let e=0;e<4;e++)for(let m=0;m<8;m++)FORMATS.push({e,m,w:formatWord(e,m)});
function versionWord(v){let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1F25);return v<<12|r}
const MASKS=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
 (x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];

/* ---------- Khung ma trận (vùng chức năng) ---------- */
function template(v){
  const size=v*4+17,mod=[],fn=[];
  for(let y=0;y<size;y++){mod.push(new Array(size).fill(false));fn.push(new Array(size).fill(false))}
  const set=(x,y,d)=>{mod[y][x]=d;fn[y][x]=true};
  for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy)),x=cx+dx,y=cy+dy;if(x>=0&&x<size&&y>=0&&y<size)set(x,y,d!==2&&d!==4)}};
  finder(3,3);finder(size-4,3);finder(3,size-4);
  const ap=alignPos(v),n=ap.length;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){if((i===0&&j===0)||(i===0&&j===n-1)||(i===n-1&&j===0))continue;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(ap[i]+dx,ap[j]+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}
  // giữ chỗ vùng định dạng
  for(let i=0;i<9;i++){fn[8][i]=fn[i][8]=true}
  for(let i=0;i<8;i++){fn[8][size-1-i]=true;fn[size-1-i][8]=true}
  if(v>=7)for(let i=0;i<18;i++){const a=size-11+i%3,b=Math.floor(i/3);fn[b][a]=fn[a][b]=true}
  return{size,mod,fn};
}
function drawFormat(t,e,mask){
  const w=formatWord(e,mask),size=t.size,b=i=>((w>>>i)&1)===1,M=t.mod;
  for(let i=0;i<=5;i++)M[i][8]=b(i);
  M[7][8]=b(6);M[8][8]=b(7);M[8][7]=b(8);
  for(let i=9;i<15;i++)M[8][14-i]=b(i);
  for(let i=0;i<8;i++)M[8][size-1-i]=b(i);
  for(let i=8;i<15;i++)M[size-15+i][8]=b(i);
  M[size-8][8]=true;
}
function drawVersion(t,v){if(v<7)return;const w=versionWord(v);for(let i=0;i<18;i++){const bit=((w>>>i)&1)===1,a=t.size-11+i%3,b=Math.floor(i/3);t.mod[b][a]=bit;t.mod[a][b]=bit}}
function zigzag(size,fn,cb){for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<size;vert++)for(let j=0;j<2;j++){
  const x=right-j,up=((right+1)&2)===0,y=up?size-1-vert:vert;if(!fn[y][x])cb(x,y)}}}

/* ---------- Mã hoá ---------- */
function rsDivisor(deg){const r=new Array(deg).fill(0);r[deg-1]=1;let root=1;for(let i=0;i<deg;i++){for(let j=0;j<deg;j++){r[j]=gmul(r[j],root);if(j+1<deg)r[j]^=r[j+1]}root=gmul(root,2)}return r}
function rsRemainder(data,div){const r=div.map(()=>0);for(const b of data){const f=b^r.shift();r.push(0);div.forEach((c,i)=>r[i]^=gmul(c,f))}return r}
function utf8(s){return Array.from(new TextEncoder().encode(s))}
function encode(text,ecl){
  const e={L:0,M:1,Q:2,H:3}[ecl||'M'];const bytes=utf8(text);
  let v=1;for(;v<=40;v++){const cc=v<10?8:16;if(4+cc+bytes.length*8<=dataCw(v,e)*8)break}
  if(v>40)throw new Error('Nội dung quá dài cho mã QR');
  // nâng mức sửa lỗi nếu vẫn vừa
  let ee=e;for(let k=e+1;k<=3;k++){const cc=v<10?8:16;if(4+cc+bytes.length*8<=dataCw(v,k)*8)ee=k}
  const cap=dataCw(v,ee)*8,bits=[];const put=(val,n)=>{for(let i=n-1;i>=0;i--)bits.push((val>>>i)&1)};
  put(4,4);put(bytes.length,v<10?8:16);bytes.forEach(b=>put(b,8));
  put(0,Math.min(4,cap-bits.length));while(bits.length%8)bits.push(0);
  for(let p=0xEC;bits.length<cap;p^=0xEC^0x11)put(p,8);
  const data=[];for(let i=0;i<bits.length;i+=8){let b=0;for(let j=0;j<8;j++)b=b<<1|bits[i+j];data.push(b)}
  const nb=NBLK[ee][v],el=ECC_CW[ee][v],raw=Math.floor(rawModules(v)/8),nShort=nb-raw%nb,sLen=Math.floor(raw/nb),div=rsDivisor(el),blocks=[];
  for(let i=0,k=0;i<nb;i++){const d=data.slice(k,k+sLen-el+(i<nShort?0:1));k+=d.length;const ec=rsRemainder(d,div);if(i<nShort)d.push(0);blocks.push(d.concat(ec))}
  const cw=[];for(let i=0;i<blocks[0].length;i++)blocks.forEach((b,j)=>{if(i!==sLen-el||j>=nShort)cw.push(b[i])});
  let best=null,bestP=Infinity;
  for(let m=0;m<8;m++){
    const t=template(v);let i=0;
    zigzag(t.size,t.fn,(x,y)=>{let d=i<cw.length*8?((cw[i>>>3]>>>(7-(i&7)))&1)===1:false;i++;if(MASKS[m](x,y))d=!d;t.mod[y][x]=d});
    drawFormat(t,ee,m);drawVersion(t,v);
    const p=penalty(t.mod);if(p<bestP){bestP=p;best=t}
  }
  return{size:best.size,modules:best.mod,version:v};
}
function penalty(M){const n=M.length;let p=0,dark=0;
  for(let y=0;y<n;y++){let run=1;for(let x=1;x<=n;x++){if(x<n&&M[y][x]===M[y][x-1])run++;else{if(run>=5)p+=run-2;run=1}}}
  for(let x=0;x<n;x++){let run=1;for(let y=1;y<=n;y++){if(y<n&&M[y][x]===M[y-1][x])run++;else{if(run>=5)p+=run-2;run=1}}}
  for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){const c=M[y][x];if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1])p+=3}
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(M[y][x])dark++;
  p+=Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10;return p}
function toSVG(text,opt){opt=opt||{};const q=encode(text,opt.ecl||'M'),b=opt.border==null?4:opt.border,n=q.size+b*2;let d='';
  for(let y=0;y<q.size;y++)for(let x=0;x<q.size;x++)if(q.modules[y][x])d+=`M${x+b},${y+b}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"${opt.size?` width="${opt.size}" height="${opt.size}"`:''} role="img" aria-label="${opt.label||'Mã QR'}"><rect width="${n}" height="${n}" fill="#FFFFFF"/><path d="${d}" fill="#000000"/></svg>`}

/* ---------- Giải mã Reed–Solomon ---------- */
function rsDecode(msg,nsym){
  const N=msg.length,syn=[];let bad=false;
  for(let i=0;i<nsym;i++){let y=0;const x=EXP[i];for(const c of msg)y=gmul(y,x)^c;syn.push(y);if(y)bad=true}
  if(!bad)return msg;
  let C=[1],B=[1],L=0,m=1,b=1;
  for(let n=0;n<nsym;n++){let d=syn[n];for(let i=1;i<=L;i++)d^=gmul(C[i]||0,syn[n-i]);
    if(d===0){m++;continue}
    const coef=gdiv(d,b),T=C.slice(),nl=Math.max(C.length,B.length+m),NC=new Array(nl).fill(0);
    for(let i=0;i<C.length;i++)NC[i]=C[i];for(let i=0;i<B.length;i++)NC[i+m]^=gmul(coef,B[i]);
    if(2*L<=n){L=n+1-L;B=T;b=d;m=1}else m++;C=NC}
  const ev=(p,x)=>{let y=0;for(let i=p.length-1;i>=0;i--)y=gmul(y,x)^p[i];return y};
  const pos=[];for(let j=0;j<N;j++){const k=N-1-j;if(ev(C,EXP[(255-k%255)%255])===0)pos.push(j)}
  if(pos.length!==L||L*2>nsym)return null;
  const om=new Array(nsym).fill(0);for(let i=0;i<nsym;i++)for(let j=0;j<C.length&&i+j<nsym;j++)om[i+j]^=gmul(syn[i],C[j]);
  const der=[];for(let i=1;i<C.length;i+=2){der[i-1]=C[i];der[i]=0}
  const out=msg.slice();
  for(const j of pos){const k=N-1-j,X=EXP[k%255],Xi=EXP[(255-k%255)%255];const den=ev(der,Xi);if(!den)return null;out[j]^=gmul(X,gdiv(ev(om,Xi),den))}
  for(let i=0;i<nsym;i++){let y=0;const x=EXP[i];for(const c of out)y=gmul(y,x)^c;if(y)return null}
  return out;
}

/* ---------- Đọc dữ liệu từ ma trận ---------- */
function readMatrix(bits){
  const size=bits.length,v=(size-17)/4;if(v<1||v>40||v%1)return null;
  const g=(x,y)=>bits[y][x]?1:0;
  let f1=0,f2=0;
  for(let i=0;i<=5;i++)f1|=g(8,i)<<i;f1|=g(8,7)<<6;f1|=g(8,8)<<7;f1|=g(7,8)<<8;for(let i=9;i<15;i++)f1|=g(14-i,8)<<i;
  for(let i=0;i<8;i++)f2|=g(size-1-i,8)<<i;for(let i=8;i<15;i++)f2|=g(8,size-15+i)<<i;
  let best=null,bd=99;const hd=(a,b)=>{let x=a^b,c=0;while(x){c+=x&1;x>>>=1}return c};
  for(const F of FORMATS){const d=Math.min(hd(F.w,f1),hd(F.w,f2));if(d<bd){bd=d;best=F}}
  if(bd>3)return null;
  const t=template(v),cw=[];let cur=0,n=0;const raw=Math.floor(rawModules(v)/8);
  zigzag(size,t.fn,(x,y)=>{if(cw.length>=raw)return;let d=bits[y][x];if(MASKS[best.m](x,y))d=!d;cur=cur<<1|(d?1:0);if(++n===8){cw.push(cur);cur=0;n=0}});
  const e=best.e,nb=NBLK[e][v],el=ECC_CW[e][v],nShort=nb-raw%nb,sLen=Math.floor(raw/nb),blocks=[];
  for(let j=0;j<nb;j++)blocks.push(new Array(sLen+1).fill(0));
  let k=0;for(let i=0;i<=sLen;i++)for(let j=0;j<nb;j++){if(i===sLen-el&&j<nShort)continue;if(k<cw.length)blocks[j][i]=cw[k++]}
  const data=[];
  for(let j=0;j<nb;j++){let b=blocks[j];if(j<nShort)b=b.slice(0,sLen-el).concat(b.slice(sLen-el+1));
    const fixed=rsDecode(b,el);if(!fixed)return null;data.push(...fixed.slice(0,fixed.length-el))}
  return parseSegments(data,v);
}
function parseSegments(data,v){
  let bit=0;const total=data.length*8;
  const rd=n=>{let r=0;for(let i=0;i<n;i++){if(bit>=total)return -1;r=r<<1|((data[bit>>>3]>>>(7-(bit&7)))&1);bit++}return r};
  const bytes=[];let text='';const flush=()=>{if(bytes.length){text+=new TextDecoder('utf-8').decode(new Uint8Array(bytes));bytes.length=0}};
  const AN='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';const cb=(a,b,c)=>v<10?a:v<27?b:c;
  while(bit+4<=total){const mode=rd(4);if(mode<=0)break;
    if(mode===4){const n=rd(cb(8,16,16));for(let i=0;i<n;i++)bytes.push(rd(8))}
    else if(mode===1){flush();let n=rd(cb(10,12,14));while(n>=3){text+=String(rd(10)).padStart(3,'0');n-=3}if(n===2)text+=String(rd(7)).padStart(2,'0');else if(n===1)text+=String(rd(4))}
    else if(mode===2){flush();let n=rd(cb(9,11,13));while(n>=2){const x=rd(11);text+=AN[Math.floor(x/45)]+AN[x%45];n-=2}if(n===1)text+=AN[rd(6)]}
    else if(mode===7){const a=rd(8);if(a&0x80)rd(a&0x40?16:8)}
    else break}
  flush();return text;
}

/* ---------- Tìm mã QR trong ảnh ---------- */
function toGray(img){const{data,width:w,height:h}=img,g=new Uint8Array(w*h);for(let i=0,j=0;i<g.length;i++,j+=4)g[i]=(data[j]*77+data[j+1]*150+data[j+2]*29)>>8;return g}
function binAdaptive(g,w,h){
  const W=w+1,S=new Uint32Array(W*(h+1));
  for(let y=0;y<h;y++){let row=0;for(let x=0;x<w;x++){row+=g[y*w+x];S[(y+1)*W+x+1]=S[y*W+x+1]+row}}
  const half=Math.max(8,Math.floor(Math.min(w,h)/8)),b=new Uint8Array(w*h);
  for(let y=0;y<h;y++){const y0=Math.max(0,y-half),y1=Math.min(h,y+half+1);
    for(let x=0;x<w;x++){const x0=Math.max(0,x-half),x1=Math.min(w,x+half+1);
      const s=S[y1*W+x1]-S[y0*W+x1]-S[y1*W+x0]+S[y0*W+x0],mean=s/((x1-x0)*(y1-y0)),p=g[y*w+x];
      b[y*w+x]=(p<mean*0.88||p<45)?1:0}}
  return b}
function binOtsu(g){const hist=new Array(256).fill(0);for(const p of g)hist[p]++;const tot=g.length;let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
  let sB=0,wB=0,best=0,th=128;for(let t=0;t<256;t++){wB+=hist[t];if(!wB)continue;const wF=tot-wB;if(!wF)break;sB+=t*hist[t];const mB=sB/wB,mF=(sum-sB)/wF,v=wB*wF*(mB-mF)*(mB-mF);if(v>best){best=v;th=t}}
  const b=new Uint8Array(g.length);for(let i=0;i<g.length;i++)b[i]=g[i]<=th?1:0;return b}
function ratioOK(s,tol){const t=s[0]+s[1]+s[2]+s[3]+s[4];if(t<7)return false;const m=t/7,v=m*(tol||0.7);
  return Math.abs(s[0]-m)<v&&Math.abs(s[1]-m)<v&&Math.abs(s[2]-3*m)<3*v&&Math.abs(s[3]-m)<v&&Math.abs(s[4]-m)<v}
function cross(b,w,h,x,y,dx,dy,maxC){
  const at=(k)=>{const xx=x+dx*k,yy=y+dy*k;if(xx<0||yy<0||xx>=w||yy>=h)return -1;return b[yy*w+xx]};
  const s=[0,0,0,0,0];let k=0;
  while(at(k)===1){s[2]++;k--}if(at(k)<0)return null;
  while(at(k)===0&&s[1]<=maxC){s[1]++;k--}if(at(k)<0||s[1]>maxC)return null;
  while(at(k)===1&&s[0]<=maxC){s[0]++;k--}if(s[0]>maxC)return null;
  k=1;while(at(k)===1){s[2]++;k++}if(at(k)<0)return null;
  while(at(k)===0&&s[3]<=maxC){s[3]++;k++}if(at(k)<0||s[3]>maxC)return null;
  while(at(k)===1&&s[4]<=maxC){s[4]++;k++}if(s[4]>maxC)return null;
  if(!ratioOK(s))return null;
  const end=k-s[4]-s[3];const c=end-s[2]/2;return{c,t:s[0]+s[1]+s[2]+s[3]+s[4]}
}
function findFinders(b,w,h){
  const cands=[];const step=h>600?2:1;
  for(let y=0;y<h;y+=step){
    const runs=[];let cur=b[y*w],st=0;
    for(let x=1;x<=w;x++){const v=x<w?b[y*w+x]:-1;if(v!==cur){runs.push([cur,x-st,st]);cur=v;st=x}}
    for(let i=0;i+4<runs.length;i++){if(runs[i][0]!==1)continue;
      const s=[runs[i][1],runs[i+1][1],runs[i+2][1],runs[i+3][1],runs[i+4][1]];if(!ratioOK(s))continue;
      const cx=Math.round(runs[i+2][2]+runs[i+2][1]/2);
      const vy=cross(b,w,h,cx,y,0,1,s[2]*2);if(!vy)continue;const cy=Math.round(y+vy.c);
      const hx=cross(b,w,h,cx,cy,1,0,s[2]*2);if(!hx)continue;const fx=cx+hx.c;
      const tot=s.reduce((a,c)=>a+c,0);
      if(Math.abs(vy.t-tot)>tot*0.6)continue;
      const dg=cross(b,w,h,Math.round(fx),cy,1,1,s[2]*2);if(!dg)continue;
      cands.push({x:fx,y:y+vy.c,m:(tot+vy.t+hx.t)/21})}
  }
  const groups=[];
  for(const c of cands){let g=groups.find(g=>Math.hypot(g.x-c.x,g.y-c.y)<Math.max(g.m,c.m)*3&&Math.abs(g.m-c.m)<Math.max(g.m,c.m)*0.6);
    if(g){g.sx+=c.x;g.sy+=c.y;g.sm+=c.m;g.n++;g.x=g.sx/g.n;g.y=g.sy/g.n;g.m=g.sm/g.n}else groups.push({x:c.x,y:c.y,m:c.m,sx:c.x,sy:c.y,sm:c.m,n:1})}
  return groups.filter(g=>g.n>=2).sort((a,b)=>b.n-a.n).slice(0,12);
}
function pickTriples(G){
  const out=[];
  for(let i=0;i<G.length;i++)for(let j=i+1;j<G.length;j++)for(let k=j+1;k<G.length;k++){
    const P=[G[i],G[j],G[k]],ms=P.map(p=>p.m);if(Math.max(...ms)/Math.min(...ms)>1.6)continue;
    const d=[[0,1],[1,2],[0,2]].map(([a,b])=>({a,b,d:Math.hypot(P[a].x-P[b].x,P[a].y-P[b].y)})).sort((x,y)=>x.d-y.d);
    const m=(ms[0]+ms[1]+ms[2])/3;if(d[0].d<m*10)continue;
    const sc=Math.abs(d[0].d-d[1].d)/d[1].d+Math.abs(d[2].d-Math.hypot(d[0].d,d[1].d))/d[2].d;if(sc>0.45)continue;
    const cornerIdx=[0,1,2].find(x=>x!==d[2].a&&x!==d[2].b);
    let A=P[cornerIdx],B=P[d[2].a],C=P[d[2].b];
    if((B.x-A.x)*(C.y-A.y)-(B.y-A.y)*(C.x-A.x)<0)[B,C]=[C,B];
    out.push({sc,TL:A,TR:B,BL:C,m})}
  return out.sort((a,b)=>a.sc-b.sc).slice(0,4);
}
function homography(src,dst){
  const A=[],B=[];for(let i=0;i<4;i++){const[x,y]=src[i],[u,v]=dst[i];A.push([x,y,1,0,0,0,-u*x,-u*y]);B.push(u);A.push([0,0,0,x,y,1,-v*x,-v*y]);B.push(v)}
  const n=8;for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;
    [A[c],A[p]]=[A[p],A[c]];[B[c],B[p]]=[B[p],B[c]];if(Math.abs(A[c][c])<1e-12)return null;
    for(let r=0;r<n;r++){if(r===c)continue;const f=A[r][c]/A[c][c];for(let k=c;k<n;k++)A[r][k]-=f*A[c][k];B[r]-=f*B[c]}}
  const h=B.map((v,i)=>v/A[i][i]);
  return(x,y)=>{const z=h[6]*x+h[7]*y+1;return[(h[0]*x+h[1]*y+h[2])/z,(h[3]*x+h[4]*y+h[5])/z]}
}
function findAlign(b,w,h,ex,ey,m){
  const R=Math.round(m*5);let best=null,bd=1e9;
  const run=(x,y,dx,dy,col)=>{let n=0;while(n<m*3){const xx=x+dx*n,yy=y+dy*n;if(xx<0||yy<0||xx>=w||yy>=h)return -1;if(b[yy*w+xx]!==col)break;n++}return n};
  for(let y=Math.max(0,Math.round(ey-R));y<=Math.min(h-1,Math.round(ey+R));y++)for(let x=Math.max(0,Math.round(ex-R));x<=Math.min(w-1,Math.round(ex+R));x++){
    if(b[y*w+x]!==1)continue;const dd=Math.hypot(x-ex,y-ey);if(dd>=bd)continue;
    let ok=true,cx=x,cy=y;
    for(const[dx,dy]of[[1,0],[0,1]]){
      const a1=run(x,y,dx,dy,1),a2=run(x,y,-dx,-dy,1);if(a1<0||a2<0){ok=false;break}
      const core=a1+a2-1;if(core<m*0.4||core>m*1.9){ok=false;break}
      const l1=run(x+dx*a1,y+dy*a1,dx,dy,0),l2=run(x-dx*a2,y-dy*a2,-dx,-dy,0);
      if(l1<m*0.4||l1>m*1.9||l2<m*0.4||l2>m*1.9){ok=false;break}
      if(dx){cx=x+(a1-a2)/2}else{cy=y+(a1-a2)/2}}
    if(ok){bd=dd;best={x:cx,y:cy}}}
  return best}
function sampleGrid(b,w,h,H,dim){
  const bits=[];for(let y=0;y<dim;y++){const row=[];for(let x=0;x<dim;x++){const[u,v]=H(x+0.5,y+0.5);const xi=Math.round(u-0.5),yi=Math.round(v-0.5);
    if(xi<0||yi<0||xi>=w||yi>=h)return null;row.push(b[yi*w+xi]===1)}bits.push(row)}return bits}
function tryLocate(b,w,h){
  const G=findFinders(b,w,h);if(G.length<3)return null;
  for(const T of pickTriples(G)){
    const{TL,TR,BL,m}=T,d=(Math.hypot(TR.x-TL.x,TR.y-TL.y)+Math.hypot(BL.x-TL.x,BL.y-TL.y))/2;
    const raw=d/m+7,base=Math.round((raw-17)/4)*4+17;
    for(const dim of[base,base+4,base-4]){if(dim<21||dim>177)continue;
      const v=(dim-17)/4;let src,dst;
      const BRx=TR.x+BL.x-TL.x,BRy=TR.y+BL.y-TL.y;
      if(v>=2){const f=(dim-10)/(dim-7),ex=TL.x+(TR.x-TL.x)*f+(BL.x-TL.x)*f,ey=TL.y+(TR.y-TL.y)*f+(BL.y-TL.y)*f;
        const al=findAlign(b,w,h,ex,ey,m)||{x:ex,y:ey};
        src=[[3.5,3.5],[dim-3.5,3.5],[3.5,dim-3.5],[dim-6.5,dim-6.5]];dst=[[TL.x,TL.y],[TR.x,TR.y],[BL.x,BL.y],[al.x,al.y]]}
      else{src=[[3.5,3.5],[dim-3.5,3.5],[3.5,dim-3.5],[dim-3.5,dim-3.5]];dst=[[TL.x,TL.y],[TR.x,TR.y],[BL.x,BL.y],[BRx,BRy]]}
      const H=homography(src,dst);if(!H)continue;
      const bits=sampleGrid(b,w,h,H,dim);if(!bits)continue;
      let r=null;try{r=readMatrix(bits)}catch(e){r=null}
      if(r!=null)return r;
      // thử ảnh soi gương (hiếm)
      const mir=bits.map((row,y)=>row.map((_,x)=>bits[x][y]));try{r=readMatrix(mir)}catch(e){r=null}if(r!=null)return r;
    }}
  return null;
}
function decode(img){
  const w=img.width,h=img.height,g=toGray(img);
  for(const bz of[binAdaptive,binOtsu]){const b=bz(g,w,h);let r=tryLocate(b,w,h);if(r!=null)return r;
    for(let i=0;i<b.length;i++)b[i]^=1;r=tryLocate(b,w,h);if(r!=null)return r}
  return null;
}

/* ---------- Trình quét (camera hoặc ảnh) ---------- */
let detector=null;try{if(root.BarcodeDetector)detector=new root.BarcodeDetector({formats:['qr_code']})}catch(e){detector=null}
async function decodeSource(src,w,h){
  if(detector){try{const r=await detector.detect(src);if(r&&r.length)return r[0].rawValue}catch(e){}}
  const s=Math.min(1,800/Math.max(w,h)),cw=Math.round(w*s),ch=Math.round(h*s);
  const c=document.createElement('canvas');c.width=cw;c.height=ch;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(src,0,0,cw,ch);
  return decode(x.getImageData(0,0,cw,ch));
}
function decodeFile(file){return new Promise(res=>{const url=URL.createObjectURL(file),im=new Image();
  im.onload=async()=>{let r=await decodeSource(im,im.naturalWidth,im.naturalHeight);
    if(r==null&&Math.max(im.naturalWidth,im.naturalHeight)>900){const c=document.createElement('canvas');const s=1600/Math.max(im.naturalWidth,im.naturalHeight);c.width=Math.round(im.naturalWidth*s);c.height=Math.round(im.naturalHeight*s);
      const x=c.getContext('2d');x.drawImage(im,0,0,c.width,c.height);r=decode(x.getImageData(0,0,c.width,c.height))}
    URL.revokeObjectURL(url);res(r)};im.onerror=()=>{URL.revokeObjectURL(url);res(null)};im.src=url})}

function openScanner(opt){
  opt=opt||{};
  const ov=document.createElement('div');
  ov.setAttribute('role','dialog');ov.setAttribute('aria-label',opt.title||'Quét mã QR');
  ov.style.cssText='position:fixed;inset:0;z-index:1000;background:rgba(10,14,20,.86);display:flex;align-items:center;justify-content:center;padding:max(16px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) max(16px,env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px));font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#16202A';
  ov.innerHTML=`<div style="background:#fff;border-radius:16px;width:min(560px,100%);max-height:100%;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box">
    <div style="display:flex;align-items:center;gap:8px"><b style="font-size:18px;flex:1">${opt.title||'Quét mã QR'}</b><button data-x style="border:1px solid #D6DCD3;background:#fff;border-radius:8px;padding:6px 12px;font:inherit;font-weight:600;cursor:pointer">Đóng</button></div>
    <div style="position:relative;background:#000;border-radius:12px;overflow:hidden;aspect-ratio:4/3;max-width:100%">
      <video playsinline muted style="width:100%;height:100%;object-fit:cover;display:block"></video>
      <div style="position:absolute;inset:14%;border:3px solid rgba(255,255,255,.85);border-radius:14px;pointer-events:none"></div>
      <div data-msg style="position:absolute;left:0;right:0;bottom:0;padding:8px 12px;background:rgba(0,0,0,.6);color:#fff;font-size:14px">Đang mở camera…</div>
    </div>
    <div data-last style="font-size:15px;min-height:22px"></div>
    <label style="display:flex;align-items:center;gap:8px;font-size:14px;color:#4E5A66;flex-wrap:wrap">Không dùng được camera? <span style="border:1px solid #D6DCD3;border-radius:8px;padding:6px 10px;cursor:pointer;color:#16202A;font-weight:600">Chọn ảnh chụp mã QR<input type="file" accept="image/*" multiple style="display:none"></span></label>
    ${opt.hint?`<div style="font-size:13px;color:#4E5A66">${opt.hint}</div>`:''}
  </div>`;
  document.body.appendChild(ov);
  const video=ov.querySelector('video'),msg=ov.querySelector('[data-msg]'),last=ov.querySelector('[data-last]');
  let stream=null,alive=true,busy=false,lastText='',lastAt=0;
  const close=()=>{alive=false;if(stream)stream.getTracks().forEach(t=>t.stop());ov.remove();document.removeEventListener('keydown',esc);opt.onClose&&opt.onClose()};
  const esc=e=>{if(e.key==='Escape')close()};document.addEventListener('keydown',esc);
  ov.querySelector('[data-x]').onclick=close;
  const handle=(text)=>{const t=Date.now();if(text===lastText&&t-lastAt<4000)return;lastText=text;lastAt=t;
    let r;try{r=opt.onResult(text)}catch(e){r={ok:false,msg:'Không đọc được nội dung mã.'}}
    r=r||{ok:true,msg:'Đã đọc mã.'};
    last.innerHTML=`<span style="color:${r.ok?'#2C7A4B':'#B42318'};font-weight:700">${r.ok?'✓':'✕'}</span> ${r.msg.replace(/</g,'&lt;')}`;
    try{const a=new(window.AudioContext||window.webkitAudioContext)(),o=a.createOscillator(),g=a.createGain();o.frequency.value=r.ok?1046:260;g.gain.value=.15;o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+.15)}catch(e){}
    if(r.ok&&opt.once)setTimeout(close,500)};
  ov.querySelector('input[type=file]').onchange=async e=>{for(const f of e.target.files){const r=await decodeFile(f);if(r!=null){lastText='';handle(r)}else last.innerHTML='<span style="color:#B42318;font-weight:700">✕</span> Không tìm thấy mã QR trong ảnh. Hãy chụp gần và rõ hơn.'}e.target.value=''};
  (async()=>{
    try{if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error('no');
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280},height:{ideal:720}},audio:false});
      if(!alive){stream.getTracks().forEach(t=>t.stop());return}
      video.srcObject=stream;await video.play();msg.textContent='Đưa mã QR vào khung';
      const loop=async()=>{if(!alive)return;if(!busy&&video.readyState>=2){busy=true;try{const r=await decodeSource(video,video.videoWidth,video.videoHeight);if(r!=null)handle(r)}catch(e){}busy=false}
        setTimeout(loop,detector?120:220)};loop();
    }catch(e){msg.textContent='Không mở được camera trên trình duyệt này. Hãy chọn ảnh chụp mã QR bên dưới.'}
  })();
  return{close};
}

const QRKit={encode,toSVG,decode,decodeFile,decodeSource,openScanner,_readMatrix:readMatrix,_rs:rsDecode};
if(typeof module!=='undefined'&&module.exports)module.exports=QRKit;else root.QRKit=QRKit;
})(typeof window!=='undefined'?window:globalThis);

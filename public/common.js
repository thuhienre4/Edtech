/* Công cụ dùng chung cho màn giáo viên và học sinh */
(function(){
const H={};
H.TYPES={
  image:{n:'Ảnh slide',d:'Ảnh xuất từ PowerPoint hoặc ảnh chụp',game:false},
  text:{n:'Slide chữ',d:'Tiêu đề và các ý chính, có thể kèm ảnh',game:false},
  quiz:{n:'Trắc nghiệm',d:'2–6 đáp án, tính giờ, cộng điểm',game:true,scored:true},
  tf:{n:'Đúng / Sai',d:'Một nhận định, chọn Đúng hoặc Sai',game:true,scored:true},
  poll:{n:'Biểu quyết',d:'Cả lớp chọn ý kiến, không chấm điểm',game:true},
  cloud:{n:'Mây từ khoá',d:'Mỗi bạn gõ tối đa 3 từ',game:true},
  match:{n:'Ghép đôi',d:'Nối vế trái với vế phải',game:true,scored:true},
  order:{n:'Sắp xếp',d:'Xếp các ý theo đúng thứ tự',game:true,scored:true},
  wheel:{n:'Vòng quay may mắn',d:'Quay tên học sinh hoặc các ô tự nhập',game:true,live:true},
  race:{n:'Đua tên lửa',d:'Các đội thi chạm thật nhanh, đội về đích trước thắng',game:true,live:true},
  react:{n:'Phản xạ nhanh',d:'Chạm ngay khi màn hình chuyển xanh, tính bằng mili giây',game:true,live:true},
  reveal:{n:'Lật ô bí mật',d:'Trả lời câu hỏi để lật ô, đoán từ khoá bí mật',game:true,live:true}
};
H.TILE=['#D93A43','#2563C9','#C9820A','#0E8F7F','#7E45B8','#C23B8B'];
H.LET='ABCDEF';
H.esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
H.vn=(x,d=0)=>Number(x||0).toLocaleString((window.LH_I18N?LH_I18N.locale:'vi-VN'),{maximumFractionDigits:d});
H.hhmm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
H.mmss=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
H.date=t=>new Date(t).toLocaleDateString((window.LH_I18N?LH_I18N.locale:'vi-VN'),{day:'2-digit',month:'2-digit',year:'numeric'});
H.lines=t=>String(t||'').split('\n').map(x=>x.trim()).filter(Boolean);
H.uid=()=>Math.random().toString(36).slice(2,10);
H.natCmp=(a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
H.get=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
H.put=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}};

/* gửi có giới hạn thời gian: mạng yếu thì báo lỗi để thử lại, không treo */
H.post=async(url,body,ms)=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),ms||10000);
  try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:c.signal,cache:'no-store'});
    if(!r.ok){const e=new Error((await r.text()).trim()||('Lỗi '+r.status));e.status=r.status;throw e}return await r.json()}
  catch(e){if(e.name==='AbortError'){const x=new Error('Mạng chậm, chưa gửi được.');x.timeout=true;throw x}throw e}finally{clearTimeout(t)}};

/* kết nối thời gian thực: tự nối lại, tự mở lại khi kết nối “treo” */
H.connect=(url,onData,onStatus)=>{let es=null,dead=false,last=Date.now(),up=null;
  const set=v=>{if(v!==up){up=v;onStatus&&onStatus(v)}};
  const open=()=>{if(dead)return;try{es&&es.close()}catch(e){}es=new EventSource(url);
    es.onopen=()=>{last=Date.now();set(true)};
    es.onmessage=e=>{last=Date.now();set(true);try{onData(JSON.parse(e.data))}catch(err){console.error(err)}};
    es.addEventListener('ping',()=>{last=Date.now();set(true)});
    es.onerror=()=>set(false)};
  open();
  const wd=setInterval(()=>{if(!dead&&Date.now()-last>25000){set(false);last=Date.now();open()}},4000);
  window.addEventListener('online',()=>{if(!dead){last=Date.now();open()}});
  document.addEventListener('visibilitychange',()=>{if(!dead&&document.visibilityState==='visible'&&Date.now()-last>12000){last=Date.now();open()}});
  return{close(){dead=true;clearInterval(wd);es&&es.close()}}};

let ac=null;
H.beep=(f,d,v)=>{try{ac=ac||new(window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();
  const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v||.18,t+.02);
  g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(ac.destination);o.start(t);o.stop(t+d+.05)}catch(e){}};
H.ring=(frac,color,track)=>{const C=2*Math.PI*160;return `<svg viewBox="0 0 360 360" aria-hidden="true"><circle cx="180" cy="180" r="160" fill="none" stroke="${track}" stroke-width="26"/><circle cx="180" cy="180" r="160" fill="none" stroke="${color}" stroke-width="26" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C*(1-Math.max(0,Math.min(1,frac)))}" transform="rotate(-90 180 180)"/></svg>`};

/* thu nhỏ ảnh trước khi lưu: slide nhẹ, học sinh tải nhanh trên Wi-Fi yếu */
H.resizeImage=(file,max,q)=>new Promise((res,rej)=>{max=max||1600;q=q||0.85;
  if(!/^image\//.test(file.type)){rej(new Error('“'+file.name+'” không phải file ảnh.'));return}
  const fr=new FileReader();fr.onerror=()=>rej(new Error('Không đọc được “'+file.name+'”.'));
  fr.onload=()=>{const im=new Image();im.onerror=()=>rej(new Error('Không mở được ảnh “'+file.name+'”.'));
    im.onload=()=>{const s=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),w=Math.round(im.naturalWidth*s),h=Math.round(im.naturalHeight*s);
      const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(im,0,0,w,h);
      res(c.toDataURL('image/jpeg',q))};im.src=fr.result};fr.readAsDataURL(file)});

/* ---------- trò chơi: vòng quay may mắn, pháo giấy, tên lửa (dùng chung màn chiếu và điện thoại) ---------- */
H.TEAMS=[{c:'#FF4D6D',d:'#B5173D'},{c:'#4CC9F0',d:'#3A56D4'},{c:'#FFD166',d:'#E07A1F'},{c:'#2EE6A8',d:'#0E8A7A'}];
H.SPIN=6500;
const RM=()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){return false}};
const f1=x=>Math.round(x*10)/10;
(function css(){const s=document.createElement('style');s.textContent=`
.lw{position:relative;aspect-ratio:1/1;width:100%;margin:0 auto;filter:drop-shadow(0 14px 30px rgba(0,0,0,.45))}
.lw-l,.lw-disc{position:absolute;inset:0;width:100%;height:100%;display:block}
.lw-disc{will-change:transform;transform-origin:50% 50%}.lw-disc svg{width:100%;height:100%;display:block}
.lw-b0,.lw-b1{fill:#FFF3C4;animation:lwb 1.2s steps(1) infinite}.lw-b1{animation-delay:.6s}
@keyframes lwb{0%{fill:#FFF6D0}50%{fill:#8A6414}}
.lw.spin .lw-b0,.lw.spin .lw-b1{animation-duration:.26s}.lw.spin .lw-b1{animation-delay:.13s}
.lw-ptr{position:absolute;left:50%;top:-5%;width:12%;transform:translateX(-50%);transform-origin:50% 32%;transition:transform .09s ease-out;z-index:2}
.lw-ptr.tk{transform:translateX(-50%) rotate(-18deg);transition:none}
.lw-ptr svg{width:100%;height:auto;display:block;filter:drop-shadow(0 4px 5px rgba(0,0,0,.55))}
.lh-confetti{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:99}
.rk{width:100%;height:auto;display:block;overflow:visible}.rk-fl{transform-origin:30px 32px;animation:rkf .11s infinite alternate}
@keyframes rkf{to{transform:scaleX(1.45) scaleY(.85)}}
.lh-pop{animation:lhpop .55s cubic-bezier(.2,1.6,.4,1) both}@keyframes lhpop{from{transform:scale(.3);opacity:0}to{transform:scale(1);opacity:1}}
@media (prefers-reduced-motion:reduce){.lw-b0,.lw-b1,.rk-fl{animation:none}.lh-pop{animation:none}}`;document.head.appendChild(s)})();

const WCOL=[['#FF5F6D','#FFC371'],['#36D1DC','#5B86E5'],['#A770EF','#E29BF7'],['#11998E','#38EF7D'],['#F7971E','#FFD200'],['#EC008C','#FC6767'],['#4776E6','#8E54E9'],['#00B09B','#96C93D']];
/* Vòng quay: lớp viền đèn (đứng yên) · đĩa các lát (quay) · lớp bóng và trục giữa (đứng yên) · kim chỉ phía trên */
H.wheel=(labels,o)=>{o=o||{};const n=Math.max(labels.length,1),R=290,C=320,used=new Set(o.used||[]),u='w'+Math.random().toString(36).slice(2,8);
  let defs='',sl='';
  WCOL.forEach((c,i)=>{defs+=`<linearGradient id="${u}g${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient>`});
  const fs=n>90?8:n>60?10:n>40?12:n>24?15:n>12?19:n>6?24:28;
  for(let i=0;i<n;i++){const a0=i/n*2*Math.PI-Math.PI/2,a1=(i+1)/n*2*Math.PI-Math.PI/2,big=a1-a0>Math.PI?1:0;
    const ci=(n>1&&i===n-1&&(n-1)%WCOL.length===0)?4:i%WCOL.length;
    const shape=n===1?`<circle cx="${C}" cy="${C}" r="${R}"`:`<path d="M${C},${C}L${f1(C+R*Math.cos(a0))},${f1(C+R*Math.sin(a0))}A${R},${R} 0 ${big} 1 ${f1(C+R*Math.cos(a1))},${f1(C+R*Math.sin(a1))}Z"`;
    sl+=`${shape} fill="url(#${u}g${ci})" stroke="rgba(255,255,255,.6)" stroke-width="${n>60?.6:1.6}"/>`;
    if(used.has(i))sl+=`${shape} fill="rgba(12,8,34,.6)"/>`;
    const am=(a0+a1)/2,x=f1(C+R*.9*Math.cos(am)),y=f1(C+R*.9*Math.sin(am));let t=String(labels[i]||'');
    // chữ chạy từ mép vào tâm, dừng trước trục giữa (khoảng 200 đơn vị): chữ dài thì nhỏ lại, quá dài mới cắt bớt
    const fz=Math.max(Math.min(fs,11),Math.min(fs,200/(.56*Math.max(1,t.length))));if(t.length*.56*fz>200)t=t.slice(0,Math.floor(200/(.56*fz))-1)+'…';
    sl+=`<text x="${x}" y="${y}" transform="rotate(${f1(am*180/Math.PI+180)} ${x} ${y})" fill="#fff" fill-opacity="${used.has(i)?.45:1}" font-size="${f1(fz)}" font-weight="800" font-family="system-ui,'Segoe UI',sans-serif" dominant-baseline="central" stroke="rgba(0,0,0,.28)" stroke-width="${fz>14?3:1.5}" paint-order="stroke">${H.esc(t)}</text>`}
  let bulbs='';for(let i=0;i<28;i++){const a=i/28*2*Math.PI;bulbs+=`<circle class="lw-b${i%2}" cx="${f1(C+305*Math.cos(a))}" cy="${f1(C+305*Math.sin(a))}" r="6.5"/>`}
  const rim=`<svg class="lw-l" viewBox="0 0 640 640" aria-hidden="true"><defs><linearGradient id="${u}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE7A3"/><stop offset=".5" stop-color="#E3A62A"/><stop offset="1" stop-color="#8C5A0B"/></linearGradient></defs><circle cx="320" cy="320" r="319" fill="#1C1342"/><circle cx="320" cy="320" r="315" fill="none" stroke="url(#${u}r)" stroke-width="7"/><circle cx="320" cy="320" r="293" fill="none" stroke="url(#${u}r)" stroke-width="6"/>${bulbs}</svg>`;
  const top=`<svg class="lw-l" viewBox="0 0 640 640" aria-hidden="true"><defs><radialGradient id="${u}s"><stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></radialGradient><radialGradient id="${u}h" cx=".35" cy=".3"><stop offset="0" stop-color="#FFF6CF"/><stop offset=".55" stop-color="#F2B530"/><stop offset="1" stop-color="#9A600A"/></radialGradient></defs><circle cx="320" cy="320" r="290" fill="url(#${u}s)"/><path d="M110,250 A220,220 0 0 1 400,95 A260,260 0 0 0 110,250Z" fill="#fff" opacity=".13"/><circle cx="320" cy="320" r="54" fill="url(#${u}h)" stroke="#7A4A06" stroke-width="3"/><circle cx="320" cy="320" r="40" fill="#1C1342"/><path d="M320,292 l8,18 20,2 -15,13 5,19 -18,-10 -18,10 5,-19 -15,-13 20,-2z" fill="#FFD54A"/></svg>`;
  const ptr=`<div class="lw-ptr"><svg viewBox="0 0 70 92" aria-hidden="true"><defs><linearGradient id="${u}p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF0B8"/><stop offset=".6" stop-color="#E9A825"/><stop offset="1" stop-color="#8C5A0B"/></linearGradient></defs><path d="M35,90 L7,32 A30,30 0 1 1 63,32 Z" fill="url(#${u}p)" stroke="#6B4205" stroke-width="2.5"/><circle cx="35" cy="30" r="12" fill="#E5384D" stroke="#FFF0B8" stroke-width="3"/></svg></div>`;
  return `<div class="lw" role="img" aria-label="Vòng quay may mắn">${rim}<div class="lw-disc" style="transform:rotate(${o.rot||0}deg)"><svg viewBox="0 0 640 640" aria-hidden="true"><defs>${defs}</defs>${sl}</svg></div>${top}${ptr}</div>`};
/* Chạy vòng quay theo đồng hồ máy chủ: máy nào mở muộn cũng nhảy đúng vào giữa vòng quay đang chạy.
 * Kim lắc (và tích tắc nếu có o.tick) mỗi khi một lát đi qua; o.done(trễ_ms) khi dừng. */
const ease=p=>1-Math.pow(1-p,4);
H.wheelRun=(el,w,srvNow,o)=>{o=o||{};if(!el||!w)return;const disc=el.querySelector('.lw-disc'),ptr=el.querySelector('.lw-ptr');if(!disc)return;
  const id=el._run=(el._run||0)+1,sl=360/Math.max(1,w.labels.length),reduce=RM();let last=null,lastT=0;
  const step=()=>{if(el._run!==id||!el.isConnected)return;
    const p=reduce?1:Math.min(1,Math.max(0,(srvNow()-w.at)/H.SPIN)),a=w.from+(w.to-w.from)*ease(p);
    disc.style.transform=`rotate(${a}deg)`;
    const k=Math.floor((((-a)%360)+360)%360/sl);
    if(last!==null&&k!==last&&p<1){const t=performance.now();if(t-lastT>45){lastT=t;if(ptr){ptr.classList.add('tk');setTimeout(()=>ptr.classList.remove('tk'),50)}o.tick&&o.tick()}}
    last=k;
    if(p<1){el.classList.add('spin');requestAnimationFrame(step)}else{el.classList.remove('spin');o.done&&o.done(srvNow()-w.at-H.SPIN)}};
  step()};

/* Pháo giấy: hai ống bắn chéo từ hai góc dưới */
H.confetti=o=>{o=o||{};if(RM())return;let c;try{c=document.createElement('canvas');c.className='lh-confetti';document.body.appendChild(c)}catch(e){return}
  const dpr=Math.min(2,window.devicePixelRatio||1),W=c.width=innerWidth*dpr,Hh=c.height=innerHeight*dpr,x=c.getContext('2d'),s=W/1100;
  const cols=o.colors||['#FF5F6D','#FFC371','#36D1DC','#A770EF','#38EF7D','#FFD200','#FC6767','#FFFFFF'],P=[],N=o.n||170;
  for(let i=0;i<N;i++){const side=i%2,sp=(Math.random()*10+9)*s;P.push({x:side?W*.02:W*.98,y:Hh*.98,vx:(side?1:-1)*sp*(.35+Math.random()*.5),vy:-(Math.random()*12+14)*s*(Hh/W>1?1.25:1),r:Math.random()*6.28,vr:(Math.random()-.5)*.35,w:(6+Math.random()*7)*s*1.4,h:(4+Math.random()*5)*s*1.4,c:cols[i%cols.length],round:Math.random()<.3})}
  const t0=performance.now();const fr=t=>{x.clearRect(0,0,W,Hh);let live=0;
    for(const p of P){p.vy+=.32*s;p.vx*=.992;p.vy*=.992;p.x+=p.vx;p.y+=p.vy;p.r+=p.vr;if(p.y<Hh+30)live++;
      x.save();x.translate(p.x,p.y);x.rotate(p.r);x.fillStyle=p.c;if(p.round){x.beginPath();x.arc(0,0,p.h/1.6,0,6.28);x.fill()}else{x.scale(1,Math.cos(p.r*2));x.fillRect(-p.w/2,-p.h/2,p.w,p.h)}x.restore()}
    if(live&&t-t0<5000)requestAnimationFrame(fr);else c.remove()};requestAnimationFrame(fr)};
H.fanfare=()=>[523,659,784,1047].forEach((f,i)=>setTimeout(()=>H.beep(f,i===3?.55:.13,.2),i*120));
/* Tên lửa hướng sang phải, lửa đuôi nhấp nháy */
H.rocket=(c,d)=>`<svg class="rk" viewBox="0 0 140 64" aria-hidden="true"><g class="rk-fl"><path d="M30,32 L-6,18 Q6,32 -6,46 Z" fill="#FF9F1C"/><path d="M30,32 L8,25 Q15,32 8,39 Z" fill="#FFF3B0"/></g><path d="M38,14 L22,-2 L56,14 Z M38,50 L22,66 L56,50 Z" fill="${d}"/><path d="M28,14 L66,14 Q104,14 134,32 Q104,50 66,50 L28,50 Q22,32 28,14 Z" fill="${c}"/><path d="M66,14 Q104,14 134,32 L66,32 Z" fill="#fff" opacity=".25"/><circle cx="90" cy="32" r="9.5" fill="#E8F6FF" stroke="${d}" stroke-width="4"/><rect x="26" y="19" width="8" height="26" rx="3" fill="${d}"/></svg>`;
H.fold=s=>String(s==null?'':s).normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
window.LH=H;
})();

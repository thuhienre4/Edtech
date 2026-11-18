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
  wheel:{n:'Vòng quay gọi tên',d:'Gọi ngẫu nhiên một bạn trong lớp',game:true}
};
H.TILE=['#D93A43','#2563C9','#C9820A','#0E8F7F','#7E45B8','#C23B8B'];
H.LET='ABCDEF';
H.esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
H.vn=(x,d=0)=>Number(x||0).toLocaleString('vi-VN',{maximumFractionDigits:d});
H.hhmm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
H.mmss=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
H.date=t=>new Date(t).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric'});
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

/* vòng quay: các lát chia đều, tên ở giữa lát */
H.wheelSVG=(names,rot)=>{const n=Math.max(names.length,1),R=300,cx=320,cy=320;let out='';
  const cols=['#2563C9','#D93A43','#C9820A','#0E8F7F','#7E45B8','#C23B8B','#3E9B5A','#1B2A4A'];
  for(let i=0;i<n;i++){const a0=i/n*2*Math.PI-Math.PI/2,a1=(i+1)/n*2*Math.PI-Math.PI/2,big=a1-a0>Math.PI?1:0;
    const x0=cx+R*Math.cos(a0),y0=cy+R*Math.sin(a0),x1=cx+R*Math.cos(a1),y1=cy+R*Math.sin(a1);
    out+=n===1?`<circle cx="${cx}" cy="${cy}" r="${R}" fill="${cols[0]}"/>`:`<path d="M${cx},${cy}L${x0},${y0}A${R},${R} 0 ${big} 1 ${x1},${y1}Z" fill="${cols[i%cols.length]}" stroke="#fff" stroke-width="2"/>`;
    const am=(a0+a1)/2,fs=n>40?11:n>24?14:n>12?18:22,nm=names[i]||'';
    const label=nm.length>18?nm.slice(0,17)+'…':nm;
    out+=`<text x="${cx+R*0.94*Math.cos(am)}" y="${cy+R*0.94*Math.sin(am)}" transform="rotate(${am*180/Math.PI+180} ${cx+R*0.94*Math.cos(am)} ${cy+R*0.94*Math.sin(am)})" fill="#fff" font-size="${fs}" font-weight="700" font-family="system-ui,sans-serif" dominant-baseline="central">${H.esc(label)}</text>`}
  return `<svg viewBox="0 0 640 680" role="img" aria-label="Vòng quay gọi tên"><g style="transform-origin:320px 320px;transform:rotate(${rot||0}deg)" class="wheelrot">${out}</g><circle cx="320" cy="320" r="40" fill="#fff" stroke="#16202A" stroke-width="3"/><path d="M296,6 L344,6 L320,58 Z" fill="#16202A"/></svg>`};
window.LH=H;
})();

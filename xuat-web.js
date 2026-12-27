// Xuất website ra thư mục website/docs để đưa lên Netlify (kéo thả thư mục docs vào app.netlify.com/drop).
// 1) Điền website/thong-tin.json   2) Chạy: node website/xuat-web.js
const fs = require('fs'), path = require('path');
const DIR = __dirname, SRC = path.join(DIR, 'src'), OUT = path.join(DIR, 'docs');

const info = JSON.parse(fs.readFileSync(path.join(DIR, 'thong-tin.json'), 'utf8'));
delete info._huong_dan;
const json = JSON.stringify(info).replace(/</g, '\\u003c');

const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#4b2fa6"/><g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="10" rx="1.5"/><path d="M9 19h6M12 15v4M8.5 10l2.5 2 4-4"/></g></svg>');
const ten = info.thuongHieu || 'Học liệu số';
// Mã xác minh Google Search Console: nhận cả dạng thẻ <meta ...> lẫn chỉ phần content
const vcode = String(info.googleVerify || '').replace(/^.*content="([^"]+)".*$/s, '$1').replace(/^google-site-verification=/, '').trim();
const verify = vcode ? '\n<meta name="google-site-verification" content="' + vcode.replace(/[^A-Za-z0-9_-]/g, '') + '">' : '';

// Địa chỉ chính của web (diaChiWeb): dùng cho thẻ canonical, sitemap.xml và robots.txt để Google tìm thấy trang
const base = String(info.diaChiWeb || '').trim().replace(/\/?$/, '/');
const pageUrl = f => base + (f === 'index.html' ? '' : f);
const pages = fs.readdirSync(SRC).filter(f => f.endsWith('.html'));
// Đếm lượt xem và chỉ chỗ gửi đơn: trên chính server thì gọi /api, trên bản sao (GitHub Pages) thì gọi về diaChiWeb
const apiOrigin = base !== '/' ? new URL(base).origin : '';
const tracker = `<script>
(function () {
  var home = ${JSON.stringify(apiOrigin)};
  window.API_WEB = location.origin === home ? '' : home;
  if (!/^https?:$/.test(location.protocol) || !home) return;
  var v = '';
  try { v = localStorage.getItem('web-v') || ''; if (!v) { v = Math.random().toString(36).slice(2, 14); localStorage.setItem('web-v', v); } } catch (e) {}
  var p = location.pathname.replace(/^\\/Edtech(?=\\/)/, '').replace(/\\/index\\.html$/, '/') || '/';
  var body = JSON.stringify({ trang: p, v: v, ref: document.referrer });
  var url = window.API_WEB + '/api/xem';
  try { if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))) return; } catch (e) {}
  try { fetch(url, { method: 'POST', body: body, keepalive: true }).catch(function () {}); } catch (e) {}
})();
</script>`;

// Bản đưa lên mạng không để lộ khung "điền ...": có data-empty thì thay bằng chữ đó, nằm trong [data-wrap] thì ẩn cả khối, còn lại thì ẩn
const finish = `<script>
document.querySelectorAll('.fill-in').forEach(function (el) {
  if (el.hidden) return;
  if (el.dataset.empty) {
    el.textContent = el.dataset.empty; el.classList.remove('fill-in');
    var unit = el.parentNode && el.parentNode.querySelector('small'); if (unit) unit.hidden = true;
    return;
  }
  (el.closest('[data-wrap]') || el).hidden = true;
});
</script>`;

// Song ngữ: từ điển en.json (chữ tiếng Việt → tiếng Anh), nút VI / EN trên thanh đầu trang
const EN = JSON.parse(fs.readFileSync(path.join(DIR, 'en.json'), 'utf8'));
const i18n = `<script>
(function () {
  var EN = {};
  var TAIL = [
    [/^Thầy cô nhắn thẳng Zalo (.+) giúp nhé\\.$/, 'Please message us on Zalo at $1.'],
    [/^Thầy cô gửi email tới (.+) giúp nhé\\.$/, 'Please email us at $1.'],
    [/^Thầy cô nhắn fanpage (.+) giúp nhé\\.$/, 'Please message our fanpage: $1.']
  ];
  var RULES = [
    [/^từ (.+)$/, function (m, a) { return 'from ' + a; }],
    [/^\\/ năm · ≈ (.+)đ\\/tháng$/, function (m, a) { return '/ year · ≈ ' + a + ' VND/month'; }],
    [/^Tiết kiệm (.+)đ so với mua riêng từng phần mềm\\.$/, function (m, a) { return 'Save ' + a + ' VND compared with buying each one separately.'; }],
    [/^(Chưa gửi được (?:đơn|đăng ký)\\.) (.+)$/, function (m, a, b) { return (EN[a] || a) + ' ' + (EN[b] || tail(b)); }],
    [/^(.+) · (Học liệu số cho giáo viên|Phần mềm hỗ trợ dạy học|Phần mềm dạy học)$/, function (m, a, b) { return (EN[a] || a) + ' · ' + EN[b]; }]
  ];
  function tail(s) { for (var i = 0; i < TAIL.length; i++) if (TAIL[i][0].test(s)) return s.replace(TAIL[i][0], TAIL[i][1]); return s; }
  function tr(s) {
    var k = s.replace(/\\s+/g, ' ').trim(); if (!k) return null;
    var out = EN[k];
    if (out == null) for (var i = 0; i < RULES.length && out == null; i++) { var m = k.match(RULES[i][0]); if (m) out = RULES[i][1].apply(null, m); }
    if (out == null) return null;
    return s.match(/^\\s*/)[0] + out + s.match(/\\s*$/)[0];
  }
  var KEY = 'web-lang', lang = 'vi';
  try { lang = localStorage.getItem(KEY) || ''; } catch (e) {}
  var q = /[?&]lang=(en|vi)/.exec(location.search); if (q) lang = q[1];
  /* Mặc định luôn là tiếng Việt: Google đọc trang bằng trình duyệt tiếng Anh, tự đổi thì Google lập chỉ mục nhầm bản dịch */
  if (lang !== 'en') lang = 'vi';
  var texts = new Map(), attrs = new Map(), ATTR = ['placeholder', 'aria-label', 'title'], busy = false, title0 = document.title;
  function doText(n) {
    var rec = texts.get(n), cur = n.nodeValue;
    if (rec && (cur === rec.t || cur === rec.o)) { if (cur === rec.t && lang === 'en') return; }
    if (!rec || (cur !== rec.t && cur !== rec.o)) { rec = { o: cur, t: tr(cur) }; if (rec.t == null) { texts.delete(n); return; } texts.set(n, rec); }
    var want = lang === 'en' ? rec.t : rec.o; if (n.nodeValue !== want) n.nodeValue = want;
  }
  function doEl(el) {
    for (var i = 0; i < ATTR.length; i++) {
      var a = ATTR[i]; if (!el.hasAttribute || !el.hasAttribute(a)) continue;
      var m = attrs.get(el) || {}, cur = el.getAttribute(a), r = m[a];
      if (!r || (cur !== r.t && cur !== r.o)) { var t = tr(cur); if (t == null) continue; r = m[a] = { o: cur, t: t }; attrs.set(el, m); }
      var want = lang === 'en' ? r.t : r.o; if (cur !== want) el.setAttribute(a, want);
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || /^(SCRIPT|STYLE|SVG)$/i.test(root.nodeName)) return;
    doEl(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.parentNode && /^(SCRIPT|STYLE)$/i.test(n.parentNode.nodeName) ? 2 : 1; } });
    var n; while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else doEl(n); }
  }
  function apply() {
    if (lang === 'en' && !window.EN_DICT) {
      var d = document.createElement('script'); d.src = 'en.js?v=${require('crypto').createHash('md5').update(JSON.stringify(EN)).digest('hex').slice(0, 8)}';
      d.onload = apply; d.onerror = function () { lang = 'vi'; apply(); }; document.head.appendChild(d); return;
    }
    if (window.EN_DICT) EN = window.EN_DICT;
    busy = true;
    document.documentElement.lang = lang;
    walk(document.body);
    var t = tr(title0); document.title = lang === 'en' && t ? t : title0;
    var b = document.getElementById('lang-btn'); if (b) { b.textContent = lang === 'en' ? 'VI' : 'EN'; b.setAttribute('aria-label', lang === 'en' ? 'Chuyển sang tiếng Việt' : 'Switch to English'); }
    busy = false;
  }
  function button() {
    var nav = document.querySelector('header nav') || document.querySelector('header .wrap');
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'lang-btn'; b.className = 'lang-btn';
    b.addEventListener('click', function () { lang = lang === 'en' ? 'vi' : 'en'; try { localStorage.setItem(KEY, lang); } catch (e) {} apply(); });
    var st = document.createElement('style');
    st.textContent = '.lang-btn{font:700 .82rem/1 inherit;letter-spacing:.04em;min-height:44px;min-width:44px;padding:8px 11px;border-radius:999px;border:1.5px solid currentColor;background:transparent;color:inherit;cursor:pointer;opacity:.85}.lang-btn:hover{opacity:1}';
    document.head.appendChild(st);
    var slot = document.getElementById('lang-slot');
    if (slot) slot.appendChild(b); else if (nav) nav.insertBefore(b, nav.firstChild); else { b.style.cssText = 'position:fixed;top:calc(10px + env(safe-area-inset-top,0px));right:calc(10px + env(safe-area-inset-right,0px));z-index:40;background:#fff;color:#222'; document.body.appendChild(b); }
  }
  button(); apply();
  new MutationObserver(function (list) {
    if (busy) return; busy = true;
    list.forEach(function (m) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doEl(m.target);
      else m.addedNodes.forEach(walk);
    });
    busy = false;
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
})();
</script>`;

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'favicon.svg'), decodeURIComponent(icon.split(',')[1]));
const enJs = 'window.EN_DICT=' + JSON.stringify(EN).replace(/</g, '\\u003c') + ';';
fs.writeFileSync(path.join(OUT, 'en.js'), enJs);

// Đầu trang và chân trang dùng chung: sửa ở đây là đổi trên mọi trang.
// Trong src: <!--DAU-TRANG-->, <!--MUC #id Tên | #id Tên--> (mục trong trang), <!--CHAN-TRANG-->
const MENU = [['engine-lab.html', 'EngineLab AI'], ['lop-hoc-chung.html', 'Lớp học chung'], ['game-hdtn.html', 'Game HĐTN-HN'], ['gop-y.html', 'Góp ý']];
const TEN = Object.assign(Object.fromEntries(MENU), { 'san-pham.html': 'Đặt hàng' });
const khungCss = `<style>
.kt{--kb:#fbfaf6;--kb2:#f2f0f8;--ki:#221d33;--ks:#5d5873;--kv:#4b2fa6;--kl:#dcd7ea;--kf:#fff;font:400 1rem/1.5 "Be Vietnam Pro",system-ui,sans-serif;color:var(--ki);background:var(--kb)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .kt{--kb:#17141f;--kb2:#1f1b2b;--ki:#ece9f5;--ks:#aaa4bf;--kv:#a992ff;--kl:#373148;--kf:#17141f}}
:root[data-theme="dark"] .kt{--kb:#17141f;--kb2:#1f1b2b;--ki:#ece9f5;--ks:#aaa4bf;--kv:#a992ff;--kl:#373148;--kf:#17141f}
.kt *{box-sizing:border-box}.kt a{color:inherit;text-decoration:none}.kt a:focus-visible,.kt button:focus-visible{outline:3px solid var(--kv);outline-offset:2px;border-radius:6px}
.kt .kw{max-width:1160px;margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
header.kt{position:sticky;top:0;z-index:25;border-bottom:1px solid var(--kl);padding-top:env(safe-area-inset-top,0px)}
header.kt .kw{display:flex;align-items:center;gap:8px 24px;min-height:62px;flex-wrap:wrap}
.k-logo{display:inline-flex;align-items:center;gap:10px;font-weight:800;font-size:1.1rem;min-height:44px;margin-right:auto}.k-logo img{width:32px;height:32px;display:block}
.k-menu{display:flex;align-items:center;gap:2px 22px}
.k-menu a{display:inline-flex;align-items:center;min-height:44px;font-weight:600;font-size:.96rem;color:var(--ks)}.k-menu a:hover{color:var(--kv)}
.k-menu a[aria-current]{color:var(--kv);box-shadow:inset 0 -3px 0 var(--kv)}
.k-menu a.k-cta{background:var(--kv);color:var(--kf);padding:0 18px;border-radius:999px;box-shadow:none}.k-menu a.k-cta:hover{filter:brightness(1.12)}
.k-more{display:none;min-height:44px;padding:0 16px;border-radius:999px;border:1.5px solid var(--kl);background:transparent;color:inherit;font:700 .95rem/1 inherit;font-family:inherit;cursor:pointer}
@media (max-width:920px){.k-more{display:inline-flex;align-items:center}.k-menu{display:none;width:100%;flex-direction:column;align-items:stretch;padding:4px 0 14px}.k-menu.mo{display:flex}.k-menu a{min-height:48px;border-top:1px solid var(--kl)}.k-menu a[aria-current]{box-shadow:none}.k-menu a.k-cta{justify-content:center;margin-top:10px;border:0}header.kt .kw{gap:8px 12px}}
.k-sub{border-bottom:1px solid var(--kl);background:var(--kb2)}
.k-sub .kw{display:flex;align-items:center;justify-content:space-between;gap:0 24px;flex-wrap:wrap;font-size:.92rem;color:var(--ks)}
.k-sub ol{list-style:none;display:flex;gap:8px;margin:0;padding:0;min-height:44px;align-items:center}.k-sub ol a{text-decoration:underline;text-underline-offset:3px}.k-sub li+li::before{content:"/";margin-right:8px}
.k-muc{display:flex;gap:0 20px;overflow-x:auto;max-width:100%}.k-muc a{display:inline-flex;align-items:center;min-height:44px;white-space:nowrap;font-weight:600}.k-muc a:hover{color:var(--kv)}
footer.kt{border-top:1px solid var(--kl);padding:40px 0 calc(40px + env(safe-area-inset-bottom,0px));font-size:.95rem}
footer.kt .kw{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr);gap:28px 40px}footer.kt p{margin:0 0 8px;color:var(--ks);max-width:44ch}
footer.kt strong{display:block;margin-bottom:6px}footer.kt ul{list-style:none;margin:0;padding:0}footer.kt li a{display:inline-flex;align-items:center;min-height:36px;color:var(--ks);overflow-wrap:anywhere}footer.kt li a:hover{color:var(--kv);text-decoration:underline}
@media (max-width:720px){footer.kt .kw{grid-template-columns:1fr 1fr}footer.kt .kw>div:first-child{grid-column:1/-1}}
</style>`;
const mucLink = (f, hien) => MENU.map(([h, t]) => `<a href="${h}"${f === h ? ' aria-current="page"' : ''}>${t}</a>`).join('');
const dauTrang = f => `<header class="kt"><div class="kw"><a class="k-logo" href="./"><img src="favicon.svg" width="32" height="32" alt=""><span>${ten}</span></a><span id="lang-slot"></span><button type="button" class="k-more" aria-expanded="false" aria-controls="k-menu">Menu</button><nav class="k-menu" id="k-menu" aria-label="Mục chính">${mucLink(f)}<a class="k-cta" href="san-pham.html"${f === 'san-pham.html' ? ' aria-current="page"' : ''}>Đặt hàng</a></nav></div></header>
<script>(function(){var b=document.querySelector('.k-more'),m=document.getElementById('k-menu');b.addEventListener('click',function(){b.setAttribute('aria-expanded',m.classList.toggle('mo'))});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&m.classList.contains('mo')){m.classList.remove('mo');b.setAttribute('aria-expanded','false');b.focus()}})})();</script>`;
const duongDan = (f, muc) => f === 'index.html' ? '' : `\n<div class="kt k-sub"><div class="kw"><nav aria-label="Đường dẫn"><ol><li><a href="./">Trang chủ</a></li><li aria-current="page">${TEN[f] || ''}</li></ol></nav>${muc.length ? `<nav class="k-muc" aria-label="Trong trang này">${muc.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}</nav>` : ''}</div></div>`;
const chanTrang = `<footer class="kt"><div class="kw"><div><strong>${ten}</strong><p>Phần mềm và game dạy học cho giáo viên, học sinh THCS, THPT.</p>${info.email ? `<p><a href="mailto:${info.email}" style="text-decoration:underline">${info.email}</a></p>` : ''}<p>© ${new Date().getFullYear()} ${ten}</p></div><div><strong>Sản phẩm</strong><ul>${MENU.slice(0, 3).map(([h, t]) => `<li><a href="${h}">${t}</a></li>`).join('')}</ul></div><div><strong>Liên hệ</strong><ul><li><a href="san-pham.html">Đặt hàng</a></li><li><a href="gop-y.html">Góp ý</a></li></ul></div></div></footer>`;

// Dữ liệu có cấu trúc (schema.org) để Google hiểu từng trang. Chỉ ghi điều có thật: không ghi giá, số sao khi chưa có.
const TO = { '@type': 'Organization', '@id': base + '#to-chuc', name: ten, url: base, logo: base + 'logo.png' };
const phanMem = (o) => Object.assign({ '@type': 'SoftwareApplication', applicationCategory: 'EducationalApplication', inLanguage: 'vi', publisher: { '@id': base + '#to-chuc' } }, o);
const game = (o) => Object.assign({ '@type': ['VideoGame', 'LearningResource'], inLanguage: 'vi', gamePlatform: 'Trình duyệt web', isAccessibleForFree: true, learningResourceType: 'Game', publisher: { '@id': base + '#to-chuc' } }, o);
const SCHEMA = {
  'index.html': [{ '@type': 'WebSite', '@id': base + '#web', url: base, name: ten, inLanguage: 'vi', publisher: { '@id': base + '#to-chuc' } },
    { '@type': 'VideoObject', name: 'EngineLab: học Công nghệ THPT bằng mô hình 3D', description: 'Động cơ bốn kì, phanh dầu và phòng lab đấu điện trong EngineLab.', thumbnailUrl: base + 'anh/video-enginelab.webp', uploadDate: '2026-12-26T00:46:50-08:00', duration: 'PT1M36S', embedUrl: 'https://www.youtube.com/embed/LjgG4fpqfSU', url: 'https://www.youtube.com/watch?v=LjgG4fpqfSU' }],
  'engine-lab.html': [phanMem({ name: 'EngineLab AI', url: 'https://enginelab.space/', operatingSystem: 'Trình duyệt web', image: base + 'anh/hop-chieu.webp', description: 'Học và dạy môn Công nghệ lớp 10, 11, 12 với mô hình 3D, phòng lab ảo, trợ lí AI, phòng quiz và kho đề.' })],
  'lop-hoc-chung.html': [phanMem({ name: 'Lớp học chung', url: pageUrl('lop-hoc-chung.html'), operatingSystem: 'Windows 10, Windows 11', image: base + 'anh/man-chieu.webp', description: 'Phần mềm lớp học tương tác không cần Internet: học sinh trả lời bằng điện thoại qua Wi-Fi của lớp.' })],
  'game-hdtn.html': [game({ name: 'Giáng sinh nhà mình', url: 'https://thuhienre4.itch.io/cd5hdtnhn10', image: base + 'anh/game-giang-sinh.webp', educationalLevel: 'Lớp 10', about: 'Hoạt động trải nghiệm, hướng nghiệp 10, Chủ đề 5: Trách nhiệm với gia đình' }),
    game({ name: 'Phường Xanh', url: 'https://thuhienre4.itch.io/cd5xaydungcongdonghdtnhn11', image: base + 'anh/game-phuong-xanh.webp', educationalLevel: 'Lớp 11', about: 'Hoạt động trải nghiệm, hướng nghiệp 11, Chủ đề 5: Phát triển cộng đồng' })]
};
const schema = f => {
  const g = [TO].concat(SCHEMA[f] || []);
  if (f !== 'index.html') g.push({ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Trang chủ', item: base }, { '@type': 'ListItem', position: 2, name: TEN[f], item: pageUrl(f) }] });
  return '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@graph': g }).replace(/</g, '\\u003c') + '</script>';
};
const OG = { 'lop-hoc-chung.html': 'og-lop-hoc-chung.jpg', 'game-hdtn.html': 'og-game.jpg' };
for (const f of pages) {
  let s = fs.readFileSync(path.join(SRC, f), 'utf8');
  const marker = /\/\*THONG-TIN\*\/[\s\S]*?\/\*HET\*\//;
  if (!marker.test(s)) throw new Error(f + ': thiếu chỗ đánh dấu /*THONG-TIN*/{}/*HET*/');
  s = s.replace(marker, () => json);
  let muc = [];
  s = s.replace(/<!--MUC (.*?)-->\n?/, (_, l) => { muc = l.split(' | ').map(t => [t.slice(0, t.indexOf(' ')), t.slice(t.indexOf(' ') + 1)]); return ''; });
  if (!s.includes('<!--DAU-TRANG-->') || !s.includes('<!--CHAN-TRANG-->')) throw new Error(f + ': thiếu <!--DAU-TRANG--> hoặc <!--CHAN-TRANG-->');
  s = s.replace('<!--DAU-TRANG-->', () => dauTrang(f) + duongDan(f, muc)).replace('<!--CHAN-TRANG-->', () => chanTrang);

  const cut = s.indexOf('</style>') + '</style>'.length;
  const head = s.slice(0, cut).replace('<meta name="claude:viewport-fit-sides" content="cover">\n', '');
  const title = (s.match(/<title>([^<]*)<\/title>/) || [])[1] || ten;
  const desc = (s.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const out = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${head}
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">${base !== '/' ? `\n<meta property="og:image" content="${base}${OG[f] || 'og.jpg'}">\n<meta property="og:site_name" content="${ten}">\n<meta property="og:locale" content="vi_VN">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="logo.png">${verify}${base !== '/' ? `\n<link rel="canonical" href="${pageUrl(f)}">\n<meta property="og:url" content="${pageUrl(f)}">` : ''}
<style>body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
${khungCss}
${tracker}${base !== '/' ? '\n' + schema(f) : ''}
</head>
<body>
${s.slice(cut).trim()}
${finish}
${i18n}
</body>
</html>
`;
  fs.writeFileSync(path.join(OUT, f), out);
  console.log('  ' + f.padEnd(22) + Math.round(out.length / 1024) + ' KB');
}

if (base !== '/') {
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages.map(f => `  <url><loc>${pageUrl(f)}</loc></url>`).join('\n') + '\n</urlset>\n');
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${base}sitemap.xml\n`);
  console.log('  sitemap.xml, robots.txt  (' + base + ')');
}

const thieu = ['thuongHieu', 'tenNguoiBan', 'email', 'giaGiaoVien', 'engineGiaGiaoVien'].filter(k => !info[k]);
const thieuGia = Object.entries(info.giaSanPham || {}).filter(([, v]) => !v).map(([k]) => k);
console.log('Đã xuất website vào ' + OUT);
if (thieu.length || thieuGia.length) console.log('Còn trống (web sẽ hiện khung đỏ "điền ..."): ' + thieu.concat(thieuGia.map(k => 'giá ' + k)).join(', '));

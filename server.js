/* Lớp Học Chung 2.0 — máy chủ lớp học chạy trên laptop giáo viên, không cần Internet.
 *
 * Giáo viên mở http://localhost/gv trên laptop; học sinh vào http://<IP laptop>/ bằng điện thoại cùng Wi-Fi.
 * Dữ liệu nằm cạnh file chương trình: BaiGiang/ (bài .lophoc), KetQua/ (CSV), TuHoc/ (bài tự học học sinh gửi về),
 * cai-dat.json (PIN, Wi-Fi), phien-day-hien-tai.json (buổi học đang dạy, để mở lại được khi lỡ tắt).
 * Chỉ dùng thư viện có sẵn của Node.js.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const { execFile } = require('child_process');
const assets = require('./assets');
const progress = require('./progress');
const { createHotspot, peersCommand, HOTSPOT_IP, WANT_PEERS } = require('./hotspot');
const { createCaptive, shouldRedirect, NAME: CAPTIVE_NAME } = require('./captive');
const createGames = require('./games');
const { createLicense } = require('./license');
const VERSION = (() => { try { return require('./package.json').version; } catch (e) { return ''; } })();

const IS_EXE = (() => { try { return require('node:sea').isSea(); } catch (e) { return false; } })();
const BASE = process.env.LOPHOC_DIR || (IS_EXE ? path.dirname(process.execPath) : __dirname);
const DIRS = { lessons: path.join(BASE, 'BaiGiang'), results: path.join(BASE, 'KetQua'), selfstudy: path.join(BASE, 'TuHoc') };
const SETTINGS_FILE = path.join(BASE, 'cai-dat.json');
const SESSION_FILE = path.join(BASE, 'phien-day-hien-tai.json');
const SCORED = new Set(['quiz', 'tf', 'match', 'order']);
const ASKED = new Set(['quiz', 'tf', 'poll', 'cloud', 'match', 'order']);
const GAMES = new Set(['race', 'react', 'reveal']);          // trò chơi khởi động: điểm cộng ngay, không chờ công bố
const LIVE_ONLY = new Set(['wheel', 'race', 'react', 'reveal']);   // chỉ chơi được trên lớp, không có trong bài tự học

/* ---------- tiện ích ---------- */
const now = () => Date.now();
const uid = (n = 8) => crypto.randomBytes(n).toString('hex').slice(0, n);
const readJSON = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { return fallback; } };
function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${uid()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, file);
}
const clean = (s, max = 200) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
const shuffle = (arr, seed) => {  // xáo trộn cố định theo seed: mọi học sinh thấy cùng một thứ tự
  const a = arr.slice(); let x = parseInt(crypto.createHash('md5').update(String(seed)).digest('hex').slice(0, 8), 16) || 1;
  for (let i = a.length - 1; i > 0; i--) { x = (x * 1103515245 + 12345) % 2147483648; const j = x % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const slug = s => clean(s, 60).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'bai-giang';

/* ---------- cài đặt ---------- */
const SETTINGS_VERSION = 2;
const newPin = () => String(crypto.randomInt(100000, 1000000));
/* cai-dat.json có số phiên bản; file của bản cũ được nâng cấp một lần khi mở chương trình.
 *   pin            mã PIN 6 số, chỉ cần khi mở màn giáo viên từ máy khác
 *   remoteTeacher  true = cho phép mở màn giáo viên từ máy khác (mặc định tắt)
 *   wifiSsid/Pass  Wi-Fi thầy cô tự nhập (khi không dùng Wi-Fi lớp từ laptop)
 *   hotspot        'auto' = tự bật Wi-Fi lớp khi mở chương trình, 'off' = thầy cô đã tắt
 *   hsSsid/hsPass/hsBand  tên, mật khẩu, băng tần Wi-Fi lớp do laptop phát */
/* Mỗi lần mở đều kiểm tra lại (không dựa vào số phiên bản), nên file sửa tay hay file cũ đều được sửa đúng. */
function migrateSettings(s) {
  if (s.hotspot !== 'off') s.hotspot = 'auto';
  if (!/^\d{6}$/.test(String(s.pin || ''))) s.pin = newPin();       // PIN 4 số dò được trong vài giây
  if (typeof s.remoteTeacher !== 'boolean') s.remoteTeacher = false;
  s.version = SETTINGS_VERSION;
  return s;
}
const loadSettings = raw => migrateSettings(Object.assign({ wifiSsid: '', wifiPass: '' }, raw));
const settings = loadSettings(readJSON(SETTINGS_FILE, {}));
writeJSON(SETTINGS_FILE, settings);
const hotspot = createHotspot(settings, () => writeJSON(SETTINGS_FILE, settings), () => broadcast());
const captive = createCaptive(HOTSPOT_IP, () => broadcast());
const license = createLicense(settings, () => writeJSON(SETTINGS_FILE, settings));
/* Wi-Fi học sinh cần vào: Wi-Fi lớp do laptop phát khi đang bật, nếu không thì Wi-Fi thầy cô tự nhập. */
const classWifi = () => (hotspot.state.on ? { ssid: settings.hsSsid, pass: settings.hsPass } : { ssid: settings.wifiSsid, pass: settings.wifiPass });
/* Mấy công cụ offline của bản 1.x, mở được ngay trong chương trình. */
const TOOLS = ['quiz-lop-hoc', 'lam-chu-24h-slide', 'quan-ly-24h-hoc-vien', 'dong-ho-lop-zoom', 'phieu-hd8', 'hdtn10-chu-de-4', 'hdtn11-chu-de-4', 'hdtn12-chu-de-4'];

/* ---------- kho bài giảng ---------- */
function lessonFile(id) { return path.join(DIRS.lessons, `${id}.lophoc`); }
function findLessonPath(id) {
  const direct = lessonFile(id);
  if (fs.existsSync(direct)) return direct;
  for (const name of fs.readdirSync(DIRS.lessons)) {   // file chép tay có tên khác id
    if (!name.endsWith('.lophoc')) continue;
    const l = readJSON(path.join(DIRS.lessons, name), null);
    if (l && l.id === id) return path.join(DIRS.lessons, name);
  }
  return null;
}
function loadLesson(id) { const p = findLessonPath(id); return p ? normalizeLesson(readJSON(p, null)) : null; }
function normalizeLesson(l) {
  if (!l || !Array.isArray(l.slides)) return null;
  l.slides = l.slides.map(s => Object.assign({ id: uid(), type: 'text', title: '', text: '', image: '', opts: [], ans: 0, time: 0, pairs: [], items: [], note: '', mode: '', goal: 0, word: '', drop: false }, s));
  l.slides.forEach(s => { if (s.type === 'tf' && (!Array.isArray(s.opts) || s.opts.length !== 2)) s.opts = ['Đúng', 'Sai']; });
  return l;
}
function listLessons() {
  fs.mkdirSync(DIRS.lessons, { recursive: true });
  const out = [];
  for (const name of fs.readdirSync(DIRS.lessons)) {
    if (!name.endsWith('.lophoc')) continue;
    const file = path.join(DIRS.lessons, name);
    const l = readJSON(file, null);
    if (!l || !Array.isArray(l.slides)) continue;
    const types = {};
    l.slides.forEach(s => { types[s.type] = (types[s.type] || 0) + 1; });
    out.push({ id: l.id || name.replace(/\.lophoc$/, ''), title: l.title || name, subject: l.subject || '', author: l.author || '',
      n: l.slides.length, types, updated: l.updated || fs.statSync(file).mtimeMs, size: fs.statSync(file).size });
  }
  return out.sort((a, b) => b.updated - a.updated);
}
function saveLesson(lesson) {
  const l = normalizeLesson(lesson);
  if (!l) throw httpError(400, 'Bài giảng không hợp lệ.');
  l.format = 'lophoc-1'; l.id = l.id || uid(10); l.updated = now();
  l.title = clean(l.title, 150) || 'Bài giảng mới';
  imgCache.clear();
  const existing = findLessonPath(l.id);
  writeJSON(existing || lessonFile(l.id), l);
  return l;
}
function deleteLesson(id) {
  const p = findLessonPath(id);
  if (!p) return;
  const bin = path.join(DIRS.lessons, '_da-xoa');
  fs.mkdirSync(bin, { recursive: true });
  fs.renameSync(p, path.join(bin, `${path.basename(p, '.lophoc')}-${now()}.lophoc`));
}

/* ---------- buổi học ---------- */
let session = null;            // { lessonId, lesson, slide, shown, started, students, tokens, resp, reveal, wheel, picked, game }
let persistT = null;
function persist() {
  clearTimeout(persistT); persistT = null;
  if (session) session.last = now();
  try { session ? writeJSON(SESSION_FILE, Object.assign({ version: 1 }, session, { lesson: undefined })) : fs.rmSync(SESSION_FILE, { force: true }); } catch (e) { /* bỏ qua */ }
}
/* Cả lớp cùng bấm trả lời: gộp các lần ghi file trong 300 ms thành một (máy cũ ổ chậm không bị khựng). */
function persistSoon() { if (!persistT) { persistT = setTimeout(persist, 300); if (persistT.unref) persistT.unref(); } }
const flushPersist = () => { if (persistT) persist(); };
const games = createGames({ get: () => session, now, clean, httpError: (...a) => httpError(...a), persistSoon });
const gameIds = () => new Set(session.lesson.slides.filter(s => GAMES.has(s.type)).map(s => s.id));
/* Buổi học bỏ quên (laptop tắt giữa giờ, hôm sau mới mở): quá 8 tiếng không hoạt động thì tự lưu kết quả và đóng,
 * để buổi sau không vào nhầm lớp cũ. Lỡ tắt chương trình giữa giờ rồi mở lại ngay thì vẫn dạy tiếp như cũ. */
const STALE_MS = 8 * 3600 * 1000;
let notice = '';
function resumeSession() {
  const saved = readJSON(SESSION_FILE, null);
  if (!saved || !saved.lessonId || !saved.students) return;
  const lesson = loadLesson(saved.lessonId);
  if (!lesson) return;
  session = Object.assign({ resp: {}, reveal: {}, wheel: {}, picked: {}, game: {} }, saved, { lesson });
  const idle = now() - (saved.last || saved.shown || saved.started || 0);
  if (idle <= STALE_MS) return;
  const when = new Date(session.started).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  let file = '';
  try { file = saveResults(); } catch (e) { /* vẫn đóng buổi học */ }
  notice = `Buổi học “${clean(lesson.title, 80)}” (${when}) để quá lâu nên đã tự kết thúc.` + (file ? ` Kết quả đã lưu: ${file}` : ' Buổi đó chưa có học sinh nào.');
  session = null; persist();
}
function startSession(id) {
  const lesson = loadLesson(id);
  if (!lesson) throw httpError(404, 'Không tìm thấy bài giảng.');
  if (session) saveResults();
  session = { lessonId: lesson.id, lesson, slide: -1, shown: now(), started: now(), students: {}, tokens: {}, resp: {}, reveal: {}, wheel: {}, picked: {}, game: {} };
  persist();
}
const currentSlide = () => (session && session.slide >= 0 ? session.lesson.slides[session.slide] : null);
const limitMs = s => Math.max(5, Number(s.time) || (s.type === 'tf' ? 15 : 20)) * 1000;
const matchRight = s => shuffle(s.pairs.map((p, k) => ({ k, text: p[1] })), s.id + 'r');
const orderItems = s => shuffle(s.items.map((t, k) => ({ k, text: t })), s.id + 'o');
const validOpts = s => s.opts.map(o => clean(o, 300));

function grade(s, v, cms) {
  if (s.type === 'quiz' || s.type === 'tf') {
    const ok = v === s.ans;
    return { ok, frac: ok ? 1 : 0, pts: ok ? Math.round(500 + 500 * Math.max(0, 1 - (cms || 0) / limitMs(s))) : 0 };
  }
  if (s.type === 'match' || s.type === 'order') {
    const n = (s.type === 'match' ? s.pairs : s.items).length || 1;
    const right = Array.isArray(v) ? v.filter((k, i) => k === i).length : 0;
    const frac = right / n;
    return { ok: frac === 1, frac, pts: Math.round(1000 * frac) };
  }
  return {};
}
function answer(student, slideId, v, cms) {
  const s = session.lesson.slides.find(x => x.id === slideId);
  if (!s || !ASKED.has(s.type)) throw httpError(400, 'Câu hỏi không tồn tại.');
  if (session.reveal[slideId]) throw httpError(409, 'Thầy cô đã công bố đáp án câu này.');
  const box = session.resp[slideId] = session.resp[slideId] || {};
  if (SCORED.has(s.type) && box[student.id]) return;                    // chỉ tính lần trả lời đầu
  if (s.type === 'cloud') v = (Array.isArray(v) ? v : []).map(w => clean(w, 30)).filter(Boolean).slice(0, 3);
  box[student.id] = Object.assign({ v, at: now() }, grade(s, v, cms));
  persistSoon();
}
/* Một lượt qua mọi câu trả lời (không phải mỗi học sinh một lượt).
 * revealedOnly: điểm học sinh thấy chỉ tính câu đã công bố, để điểm nhảy không lộ đúng/sai trước giờ. */
function ranking(revealedOnly = false) {
  const pts = {}, live = gameIds();
  for (const [slideId, box] of Object.entries(session.resp)) {
    if (revealedOnly && !session.reveal[slideId] && !live.has(slideId)) continue;
    for (const [sid, a] of Object.entries(box)) if (a.pts) pts[sid] = (pts[sid] || 0) + a.pts;
  }
  return Object.values(session.students).map(s => ({ id: s.id, name: s.name, pts: pts[s.id] || 0 }))
    .sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name, 'vi'));
}
function result(s) {
  const box = session.resp[s.id] || {}, list = Object.values(box), n = list.length;
  const r = { n };
  if (s.type === 'quiz' || s.type === 'tf' || s.type === 'poll') {
    r.counts = s.opts.map((_, k) => list.filter(a => a.v === k).length);
  }
  if (s.type === 'cloud') {
    const c = {};
    list.forEach(a => (a.v || []).forEach(w => { const k = w.toLowerCase(); c[k] = c[k] || { w, c: 0 }; c[k].c++; }));
    r.words = Object.values(c).sort((a, b) => b.c - a.c).slice(0, 60);
  }
  if (s.type === 'match' || s.type === 'order') {
    const total = (s.type === 'match' ? s.pairs : s.items).length;
    r.per = Array.from({ length: total }, (_, i) => list.filter(a => Array.isArray(a.v) && a.v[i] === i).length);
    r.full = list.filter(a => a.ok).length;
    r.avg = n ? Math.round(list.reduce((t, a) => t + (a.frac || 0), 0) / n * 100) : 0;
  }
  return r;
}

/* ---------- trạng thái gửi cho từng màn hình ---------- */
const imgURL = s => (s.image ? `/img?l=${encodeURIComponent(session.lessonId)}&s=${encodeURIComponent(s.id)}&v=${s.image.length}` : '');
function sessionInfo() {
  return { lesson: { id: session.lessonId, title: session.lesson.title, n: session.lesson.slides.length }, slide: session.slide,
    shown: session.shown, started: session.started, present: Object.keys(session.students).length };
}
function teacherSlide(s) {
  const out = { id: s.id, type: s.type, title: s.title, text: s.text, note: s.note, img: imgURL(s), reveal: !!session.reveal[s.id] };
  if (s.type === 'quiz' || s.type === 'tf' || s.type === 'poll') { out.opts = validOpts(s); out.ans = s.ans; }
  if (s.type === 'quiz' || s.type === 'tf') out.limit = limitMs(s);
  if (s.type === 'match') { out.pairs = s.pairs; out.left = s.pairs.map(p => p[0]); out.right = matchRight(s); }
  if (s.type === 'order') { out.items = orderItems(s); out.itemsKey = s.items; }
  if (ASKED.has(s.type)) out.result = result(s);
  if (LIVE_ONLY.has(s.type)) Object.assign(out, games.view(s));
  return out;
}
function teacherState() {
  const u = urls();
  const base = { now: now(), urls: u, wifi: classWifi(), fw: firewall, netWarn: u.length ? '' : 'Laptop chưa vào Wi-Fi nào.', notice,
    remote: { on: !!settings.remoteTeacher, pin: settings.pin },
    hotspot: hotspot.view(), captive: hotspot.state.on ? captive.status : null, license: license.view(), version: VERSION };
  if (!session) return Object.assign(base, { session: null });
  const s = currentSlide(), box = s ? (session.resp[s.id] || {}) : {};
  return Object.assign(base, {
    session: sessionInfo(),
    slides: session.lesson.slides.map(x => ({ type: x.type, title: x.title })),
    slide: s ? teacherSlide(s) : null,
    students: Object.values(session.students).map(st => {
      const a = box[st.id];
      return { id: st.id, name: st.name, joined: st.joined, online: online.has(st.id), answered: !!a, ok: a && SCORED.has(s.type) ? a.ok : undefined, frac: a ? a.frac : undefined };
    }),
    rank: ranking(),
  });
}
function studentState(token, rank) {
  if (!session) return { now: now(), session: null };
  const st = session.students[session.tokens[token]];
  if (!st) return { now: now(), session: sessionInfo(), me: null };
  rank = rank || ranking(true);
  const idx = rank.findIndex(r => r.id === st.id);
  const out = { now: now(), session: sessionInfo(), me: { id: st.id, name: st.name, pts: rank[idx].pts, rank: idx + 1, of: rank.length }, top: rank.slice(0, 5) };
  const s = currentSlide();
  if (s) {
    const rv = !!session.reveal[s.id], mine = (session.resp[s.id] || {})[st.id];
    const v = { id: s.id, type: s.type, title: s.title, text: s.text, img: imgURL(s), reveal: rv };
    if (s.type === 'quiz' || s.type === 'tf' || s.type === 'poll') v.opts = validOpts(s);
    if (s.type === 'quiz' || s.type === 'tf') v.limit = limitMs(s);
    if (s.type === 'match') { v.left = s.pairs.map(p => p[0]); v.right = matchRight(s); }
    if (s.type === 'order') v.items = orderItems(s);
    if (mine) v.mine = { v: mine.v, ok: rv ? mine.ok : undefined, pts: rv ? mine.pts : undefined, frac: rv ? mine.frac : undefined };
    if (s.type === 'poll' || s.type === 'cloud') v.result = result(s);              // xem trực tiếp
    if (rv && (s.type === 'quiz' || s.type === 'tf')) v.result = { ans: s.ans };
    if (rv && s.type === 'match') v.result = { pairs: s.pairs };
    if (rv && s.type === 'order') v.result = { items: s.items };
    if (LIVE_ONLY.has(s.type)) Object.assign(v, games.view(s, st.id));
    if (s.type === 'reveal' && !v.done) v.img = '';       // ảnh bí mật chỉ gửi xuống điện thoại khi đã công bố
    out.slide = v;
  } else out.slide = null;
  return out;
}

/* ---------- kết nối thời gian thực (SSE) ---------- */
const clients = new Set();         // { res, kind: 'gv'|'hs', token, sid }
const online = new Set();
function refreshOnline() { online.clear(); for (const c of clients) if (c.sid) online.add(c.sid); }
const isOnline = id => { for (const c of clients) if (c.sid === id && !c.res.destroyed) return true; return false; };
const answeredCount = id => Object.values(session.resp).filter(box => box[id]).length;
/* So tên khi vào lại: không phân biệt hoa thường, dấu, khoảng trắng thừa ("nguyen van an" = "Nguyễn  Văn An"). */
const nameKey = s => clean(s, 60).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
/* Với 40+ điện thoại, sóng Wi-Fi là thứ khan nhất. Vì vậy:
 *  - thao tác của thầy cô đẩy đi sau 40 ms; học sinh vào lớp / trả lời / mất kết nối được gộp trong 250 ms;
 *  - mỗi màn hình chỉ nhận gói mới khi nội dung của nó thật sự đổi (cả lớp đang trả lời trắc nghiệm thì
 *    điện thoại các bạn khác không nhận gì, chỉ màn giáo viên cập nhật);
 *  - trạng thái tính một lần cho mỗi học sinh, bảng điểm một lần cho cả lượt;
 *  - điện thoại "chết" giữ hàng đợi quá lớn thì bị cắt để không giữ bộ nhớ (nó tự nối lại khi sống lại). */
const FAST = 40, SLOW = 250, MAX_BACKLOG = 256 * 1024;
let pushT = null, pushDue = 0;
function broadcast(ms = FAST) {
  const due = now() + ms;
  if (pushT && pushDue <= due) return;
  clearTimeout(pushT); pushDue = due;
  pushT = setTimeout(() => { pushT = null; pushAll(); }, ms);
}
const body = o => { const rest = Object.assign({}, o); delete rest.now; return JSON.stringify(rest); };
const frame = (b, t) => `data: {"now":${t}${b.length > 2 ? ',' : ''}${b.slice(1)}\n\n`;
function write(c, text) {
  if (c.res.writableLength > MAX_BACKLOG) { clients.delete(c); c.res.destroy(); return; }
  try { c.res.write(text); } catch (e) { /* đóng sau */ }
}
function stateFor(c, rank) { return c.kind === 'gv' ? teacherState() : studentState(c.token, rank); }
function pushAll() {
  refreshOnline();
  const t = now(), rank = session ? ranking(true) : null, cache = new Map();
  for (const c of clients) {
    const key = c.kind === 'gv' ? 'gv' : 'hs:' + ((session && session.tokens[c.token]) || '');
    let b = cache.get(key);
    if (b === undefined) { b = body(stateFor(c, rank)); cache.set(key, b); }
    if (b === c.last) continue;
    c.last = b; write(c, frame(b, t));
  }
}
function pushOne(c) { c.last = body(stateFor(c)); write(c, frame(c.last, now())); }
setInterval(() => { for (const c of clients) write(c, 'event: ping\ndata: 1\n\n'); }, 15000).unref();
setInterval(() => { if (session && games.tick(currentSlide(), online)) broadcast(); }, 250).unref();

/* ---------- mạng ---------- */
function urls() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) {
    if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(`http://${a.address}${PORT === 80 ? '' : ':' + PORT}/`);
  }
  // Wi-Fi lớp do laptop phát lên đầu: đó là địa chỉ cố định in trên thẻ vào lớp.
  return out.sort((a, b) => b.includes(HOTSPOT_IP) - a.includes(HOTSPOT_IP));
}
const firewall = { ready: true, msg: '' };
function checkFirewall() {
  if (process.platform !== 'win32') return;
  execFile('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=LopHocChung'], { windowsHide: true }, (err, out) => {
    firewall.ready = !err && /LopHocChung/.test(out || '');
    firewall.msg = firewall.ready ? '' : 'Bấm "Sửa lỗi kết nối" để cho phép điện thoại học sinh vào lớp.';
    broadcast();
  });
}
/* Chạy lệnh PowerShell với quyền quản trị (Windows hỏi Có / Yes). */
function elevate(cmd, done) {
  execFile('powershell', ['-NoProfile', '-Command', `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-Command',"${cmd.replace(/"/g, '`"')}"`], { windowsHide: true }, () => done());
}
function fixFirewall() {
  if (process.platform !== 'win32') return;
  const exe = process.execPath.replace(/'/g, "''");
  const cmd = `netsh advfirewall firewall delete rule name=LopHocChung; netsh advfirewall firewall add rule name=LopHocChung dir=in action=allow program='${exe}' enable=yes profile=any; netsh advfirewall firewall add rule name=LopHocChung dir=in action=allow protocol=TCP localport=${PORT} profile=any`;
  firewall.busy = true; broadcast();
  elevate(cmd, () => { firewall.busy = false; checkFirewall(); });
}
/* Wi-Fi lớp từ laptop: nâng giới hạn 8 máy của Windows lên WANT_PEERS rồi bật lại điểm phát sóng. */
function raisePeers() {
  if (process.platform !== 'win32' || hotspot.state.busy) return;
  const wasOn = hotspot.state.on;
  Object.assign(hotspot.state, { busy: true, msg: 'Đang mở rộng Wi-Fi lớp… Windows sẽ hỏi quyền: hãy bấm Có / Yes.' }); broadcast();
  elevate(peersCommand(WANT_PEERS), async () => {
    hotspot.state.busy = false;
    await hotspot.refreshPeers();
    if (wasOn) { const st = await hotspot.set(true); if (st.on) captive.start(PORT); } else broadcast();
  });
}

/* ---------- kết quả buổi học ---------- */
function resultRows() {
  const asked = session.lesson.slides.filter(s => ASKED.has(s.type) || GAMES.has(s.type));
  let q = 0, gm = 0;
  const head = ['STT', 'Họ và tên', 'Vào lớp lúc', 'Tổng điểm', ...asked.map(s => (GAMES.has(s.type) ? `Trò chơi ${++gm}: ` : `Câu ${++q}: `) + clean(s.title, 50))];
  const rows = ranking().map((r, i) => {
    const st = session.students[r.id];
    return [i + 1, r.name, new Date(st.joined).toLocaleTimeString('vi-VN'), r.pts, ...asked.map(s => {
      const a = (session.resp[s.id] || {})[r.id];
      if (!a) return '';
      if (GAMES.has(s.type)) return a.pts ? `+${a.pts}` : '';
      if (SCORED.has(s.type)) return a.ok ? `Đúng (+${a.pts})` : (a.frac > 0 ? `Đúng ${Math.round(a.frac * 100)}% (+${a.pts})` : 'Sai');
      if (s.type === 'poll') return validOpts(s)[a.v] || '';
      if (s.type === 'cloud') return (a.v || []).join(', ');
      return '';
    })];
  });
  return [head, ...rows];
}
function saveResults() {
  if (!session || !Object.keys(session.students).length) return '';
  fs.mkdirSync(DIRS.results, { recursive: true });
  const d = new Date(session.started), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
  const file = path.join(DIRS.results, `${stamp}_${slug(session.lesson.title)}.csv`);
  const csv = resultRows().map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  fs.writeFileSync(file, '﻿' + csv);
  progress.recordSession(DIRS.results, session, ranking(), SCORED, ASKED);
  return path.relative(BASE, file);
}

/* ---------- HTTP ---------- */
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
/* Màn giáo viên từ máy khác (máy tính bảng…):
 *  - mặc định tắt; thầy cô bật trên laptop ("Cho phép mở từ máy khác");
 *  - nhập đúng PIN một lần thì máy đó nhận cookie đăng nhập (HttpOnly), PIN không nằm trên địa chỉ trang;
 *  - sai 5 lần: khoá máy đó 1 phút, mỗi lần sai tiếp theo khoá gấp đôi (tối đa 30 phút) → không dò được PIN. */
const teacherCookies = new Set();
const pinFails = new Map();          // địa chỉ IP → { n, until }
const COOKIE = 'lhgv';
const cookieOf = req => { const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{32})`).exec(req.headers.cookie || ''); return m ? m[1] : ''; };
const sameSecret = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
function teacherAuth(req, pin) {
  if (isLocal(req)) return { ok: true };
  if (!settings.remoteTeacher) return { ok: false, status: 403, msg: 'Màn hình giáo viên đang chỉ mở được trên laptop. Trên laptop, bật “Cho phép mở từ máy khác” ở mục Vào lớp.' };
  const c = cookieOf(req);
  if (c && teacherCookies.has(c)) return { ok: true };
  if (!pin) return { ok: false, status: 403, msg: 'Cần nhập mã PIN.' };
  const ip = req.socket.remoteAddress, f = pinFails.get(ip) || { n: 0, until: 0 };
  if (f.until > now()) return { ok: false, status: 429, msg: `Nhập sai nhiều lần. Thử lại sau ${Math.ceil((f.until - now()) / 1000)} giây.` };
  if (sameSecret(pin, settings.pin)) { pinFails.delete(ip); return { ok: true, fresh: true }; }
  f.n++;
  if (f.n >= 5) f.until = now() + Math.min(30 * 60000, 60000 * 2 ** (f.n - 5));
  pinFails.set(ip, f);
  return { ok: false, status: f.until > now() ? 429 : 403, msg: f.until > now() ? `Nhập sai nhiều lần. Thử lại sau ${Math.ceil((f.until - now()) / 1000)} giây.` : 'Mã PIN chưa đúng.' };
}
function issueCookie(res) { const c = crypto.randomBytes(16).toString('hex'); teacherCookies.add(c); res.setHeader('Set-Cookie', `${COOKIE}=${c}; HttpOnly; SameSite=Strict; Path=/`); }
const pinOk = (req, pin) => teacherAuth(req, pin).ok;
function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(status, Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-store' }, extra));
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
function readBody(req, limit = 60 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(httpError(413, 'Dữ liệu quá lớn.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(httpError(400, 'Dữ liệu không đọc được.')); } });
    req.on('error', reject);
  });
}

/* Trang và script: nén gzip (nhỏ đi 3–5 lần trên sóng yếu) và trả 304 khi điện thoại đã có bản giống hệt. */
const imgCache = new Map();
const packed = new Map();
function sendPage(req, res, name, type) {
  const text = assets.page(name);
  let p = packed.get(name);
  if (!p || p.text !== text) {
    const raw = Buffer.from(text);
    p = { text, raw, gz: zlib.gzipSync(raw, { level: 9 }), etag: `"${crypto.createHash('md5').update(raw).digest('hex')}"` };
    packed.set(name, p);
  }
  const head = { 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: p.etag, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === p.etag) { res.writeHead(304, head); return res.end(); }
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, Object.assign(head, gz ? { 'Content-Encoding': 'gzip' } : {}, { 'Content-Length': (gz ? p.gz : p.raw).length }));
  res.end(req.method === 'HEAD' ? undefined : gz ? p.gz : p.raw);
}
const HTML = 'text/html; charset=utf-8', JS = 'text/javascript; charset=utf-8';

const routes = {
  'GET /': (req, res) => sendPage(req, res, 'hs.html', HTML),
  'GET /gv': (req, res) => sendPage(req, res, 'gv.html', HTML),
  'GET /tien-do': (req, res) => sendPage(req, res, 'tien-do.html', HTML),
  'GET /common.js': (req, res) => sendPage(req, res, 'common.js', JS),
  'GET /qrkit.js': (req, res) => sendPage(req, res, 'qrkit.js', JS),
  'GET /i18n.js': (req, res) => sendPage(req, res, 'i18n.js', JS),
  'GET /i18n-en.js': (req, res) => sendPage(req, res, 'i18n-en.js', JS),
  'POST /api/check': async (req, res) => {
    const b = await readBody(req, 4096), a = teacherAuth(req, String(b.pin || ''));
    if (a.fresh) issueCookie(res);
    send(res, 200, { ok: a.ok, msg: a.ok ? '' : a.msg });
  },
  'GET /api/lessons': (req, res, q) => { needPin(req, q.get('pin')); send(res, 200, { dir: DIRS.lessons, lessons: listLessons() }); },
  'GET /api/lesson': (req, res, q) => {
    needPin(req, q.get('pin'));
    const l = loadLesson(q.get('id'));
    if (!l) throw httpError(404, 'Không tìm thấy bài giảng.');
    if (q.get('download')) return send(res, 200, JSON.stringify(l, null, 1), 'application/octet-stream', { 'Content-Disposition': `attachment; filename="${slug(l.title)}.lophoc"` });
    send(res, 200, l);
  },
  'POST /api/lesson': async (req, res) => {
    const b = await readBody(req); needPin(req, b.pin);
    if (b.action === 'save' || b.action === 'import') {
      const lesson = Object.assign({}, b.lesson);
      if (b.action === 'import' && lesson.id && findLessonPath(lesson.id)) lesson.id = uid(10);   // không ghi đè bài đang có
      return send(res, 200, { id: saveLesson(lesson).id });
    }
    if (b.action === 'duplicate') {
      const l = loadLesson(b.id); if (!l) throw httpError(404, 'Không tìm thấy bài giảng.');
      return send(res, 200, { id: saveLesson(Object.assign({}, l, { id: uid(10), title: `${l.title} (bản sao)` })).id });
    }
    if (b.action === 'delete') { deleteLesson(b.id); return send(res, 200, { ok: true }); }
    throw httpError(400, 'Thao tác không hợp lệ.');
  },
  'GET /img': (req, res, q) => {
    // Cả lớp cùng tải một ảnh: giải mã base64 một lần rồi giữ trong bộ nhớ.
    const key = `${q.get('l')}|${q.get('s')}|${q.get('v')}`;
    let img = imgCache.get(key);
    if (!img) {
      const l = session && session.lessonId === q.get('l') ? session.lesson : loadLesson(q.get('l'));
      const s = l && l.slides.find(x => x.id === q.get('s'));
      const m = s && /^data:([^;]+);base64,(.*)$/s.exec(s.image || '');
      if (!m) throw httpError(404, 'Không có ảnh.');
      const buf = Buffer.from(m[2], 'base64');
      img = { type: m[1], buf, etag: `"${crypto.createHash('md5').update(buf).digest('hex')}"` };
      if (imgCache.size >= 120) imgCache.delete(imgCache.keys().next().value);
      imgCache.set(key, img);
    }
    const head = { 'Content-Type': img.type, 'Cache-Control': 'public, max-age=31536000, immutable', ETag: img.etag };
    if (req.headers['if-none-match'] === img.etag) { res.writeHead(304, head); return res.end(); }
    res.writeHead(200, Object.assign(head, { 'Content-Length': img.buf.length }));
    res.end(img.buf);
  },
  'GET /events': (req, res, q) => {
    const kind = q.get('gv') ? 'gv' : 'hs';
    if (kind === 'gv') needPin(req, q.get('pin'));
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const token = q.get('token') || '';
    const c = { res, kind, token, sid: session && session.tokens[token], last: null };
    req.socket.setNoDelay(true);
    clients.add(c); refreshOnline(); pushOne(c);       // máy mới nhận ngay trạng thái của mình
    broadcast(SLOW);                                   // các máy khác (màn giáo viên: chấm xanh) cập nhật sau
    req.on('close', () => { clients.delete(c); broadcast(SLOW); });
  },
  'POST /api/s': async (req, res) => {
    const b = await readBody(req, 64 * 1024);
    if (b.type === 'join') {
      if (!session) throw httpError(409, 'Thầy cô chưa mở lớp.');
      const name = clean(b.name, 60);
      if (name.length < 2) throw httpError(400, 'Hãy nhập đầy đủ họ tên.');
      const key = nameKey(name), list = Object.values(session.students);
      let sid = session.tokens[b.token];
      const rename = !!sid;                      // còn token: đổi tên như cũ; vào lại theo tên thì giữ tên ban đầu (danh sách, file Excel không đổi)
      if (!sid) sid = list.find(s => s.cid && s.cid === b.cid && nameKey(s.name) === key)?.id;   // vào lại trên cùng máy
      // Vào lại từ máy/trình duyệt khác (hết pin mượn máy bạn, quét QR bằng Zalo rồi mở Chrome…): học sinh đã xác nhận đúng là mình.
      const same = b.same && session.students[b.same];
      if (!sid && same && nameKey(same.name) === key) sid = same.id;
      // Đã có bạn cùng tên trong lớp: hỏi lại trước, để hai bạn trùng tên không bị gộp làm một.
      // Vẫn hỏi cả khi bạn đó còn kết nối: tab Zalo/Chrome cũ chạy ngầm vẫn giữ kết nối dù học sinh đã chuyển máy.
      if (!sid && !b.fresh) {
        const twins = list.filter(s => nameKey(s.name) === key);
        const twin = twins.find(s => !isOnline(s.id)) || twins[0];
        if (twin) return send(res, 200, { ask: { id: twin.id, name: twin.name, joined: twin.joined, answered: answeredCount(twin.id), online: isOnline(twin.id) } });
      }
      if (!sid) { sid = uid(8); session.students[sid] = { id: sid, name, cid: clean(b.cid, 40), joined: now() }; }
      if (rename) session.students[sid].name = name;
      if (b.cid) session.students[sid].cid = clean(b.cid, 40);      // lần sau vào lại trên máy này không phải hỏi
      const token = uid(16); session.tokens[token] = sid;
      games.arrive(currentSlide());
      persistSoon(); broadcast(SLOW);
      return send(res, 200, { token });
    }
    if (b.type === 'answer') {
      if (!session || !session.students[session.tokens[b.token]]) throw httpError(401, 'Buổi học đã kết thúc hoặc bạn đã bị xoá khỏi lớp.');
      answer(session.students[session.tokens[b.token]], b.slide, b.v, Number(b.cms) || 0);
      broadcast(SLOW);
      return send(res, 200, { ok: true });
    }
    if (b.type === 'game') {
      const st = session && session.students[session.tokens[b.token]];
      if (!st) throw httpError(401, 'Buổi học đã kết thúc hoặc bạn đã bị xoá khỏi lớp.');
      const s = currentSlide();
      if (!s || s.id !== b.slide) return send(res, 200, { ok: false });      // thầy cô đã chuyển slide: bỏ qua lặng lẽ
      games.student(s, st.id, b);
      broadcast(SLOW);
      return send(res, 200, { ok: true });
    }
    throw httpError(400, 'Thao tác không hợp lệ.');
  },
  'POST /api/t': async (req, res) => {
    const b = await readBody(req); needPin(req, b.pin);
    const t = b.type;
    if (t === 'license') { const r = license.activate(b.key); if (!r.ok) throw httpError(400, r.msg); broadcast(); return send(res, 200, r); }
    if (t === 'start') { if (!license.canTeach()) throw httpError(403, license.blockedMsg()); startSession(b.id); notice = ''; broadcast(); return send(res, 200, { ok: true }); }
    if (t === 'dismiss') { notice = ''; broadcast(); return send(res, 200, { ok: true }); }
    if (t === 'wifi') { settings.wifiSsid = clean(b.ssid, 32); settings.wifiPass = clean(b.pass, 63); writeJSON(SETTINGS_FILE, settings); broadcast(); return send(res, 200, { ok: true }); }
    if (t === 'hotspot') {
      hotspot.set(!!b.on).then(st => (st.on ? captive.start(PORT) : captive.stop()));
      return send(res, 200, { ok: true });
    }
    if (t === 'peers') { raisePeers(); return send(res, 200, { ok: true }); }
    if (t === 'remote' || t === 'newPin' || t === 'hsNewPass') {
      if (!isLocal(req)) throw httpError(403, 'Chỉ đổi được trên laptop chạy chương trình.');
      if (t === 'remote') settings.remoteTeacher = !!b.on;
      if (t === 'newPin' || (t === 'remote' && !b.on)) { if (t === 'newPin') settings.pin = newPin(); teacherCookies.clear(); }   // máy khác phải nhập lại PIN
      if (t === 'hsNewPass') hotspot.newPass().then(st => (st.on ? captive.start(PORT) : null));
      writeJSON(SETTINGS_FILE, settings); broadcast();
      return send(res, 200, { ok: true });
    }
    if (t === 'hotspotBand') {
      hotspot.setBand(b.band).then(st => (st.on ? captive.start(PORT) : null));
      return send(res, 200, { ok: true });
    }
    if (t === 'hotspotSettings') {
      if (process.platform === 'win32') execFile('cmd', ['/c', 'start', 'ms-settings:network-mobilehotspot'], { windowsHide: true }, () => {});
      return send(res, 200, { ok: true });
    }
    if (!session) throw httpError(409, 'Chưa có buổi học nào đang mở.');
    if (t === 'goto') { const v = Math.max(-1, Math.min(session.lesson.slides.length - 1, Number(b.v))); if (v !== session.slide) { session.slide = v; session.shown = now(); games.arrive(currentSlide()); } }
    else if (t === 'reveal') { const s = currentSlide(); if (s) session.reveal[s.id] = !!b.v; }
    else if (t === 'resetSlide') { const s = currentSlide(); if (s) { delete session.resp[s.id]; delete session.reveal[s.id]; games.reset(s); games.arrive(s); session.shown = now(); } }
    else if (t === 'spin') {
      const s = currentSlide(); if (!s || s.type !== 'wheel') throw httpError(400, 'Slide này không phải vòng quay.');
      games.spin(s);
    }
    else if (t === 'game') {
      const s = currentSlide(); if (!s || !LIVE_ONLY.has(s.type)) throw httpError(400, 'Slide này không phải trò chơi.');
      games.teacher(s, b.op, b);
    }
    else if (t === 'kick') { delete session.students[b.id]; for (const [tok, sid] of Object.entries(session.tokens)) if (sid === b.id) delete session.tokens[tok]; for (const box of Object.values(session.resp)) delete box[b.id]; }
    else if (t === 'export') { const file = saveResults(); persist(); return send(res, 200, { tsv: resultRows().map(r => r.join('\t')).join('\n'), file }); }
    else if (t === 'end') { const file = saveResults(); session = null; persist(); broadcast(); return send(res, 200, { file }); }
    else throw httpError(400, 'Thao tác không hợp lệ.');
    persist(); broadcast();
    send(res, 200, { ok: true });
  },
  'POST /api/fixnet': async (req, res) => { const b = await readBody(req); needPin(req, b.pin); fixFirewall(); send(res, 200, { ok: true }); },
};
function needPin(req, pin) { const a = teacherAuth(req, pin); if (!a.ok) throw httpError(a.status, a.msg); }
Object.assign(routes, progress.routes({ DIRS, needPin, readBody, send, httpError, loadLesson, assets, BASE, slug, uid, clean }));

function knownHosts() { return new Set(urls().map(x => new URL(x).hostname).concat(['localhost', '127.0.0.1', HOTSPOT_IP])); }

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  // Điện thoại vừa vào Wi-Fi lớp kiểm tra Internet / gõ tên miền lạ: đưa thẳng tới trang lớp học.
  if (hotspot.state.on && req.method === 'GET' && shouldRedirect(req.headers.host, u.pathname, knownHosts())) {
    res.writeHead(302, { Location: captive.status.dns ? `http://${CAPTIVE_NAME}/` : `http://${HOTSPOT_IP}${PORT === 80 ? '' : ':' + PORT}/`, 'Cache-Control': 'no-store' });
    return res.end();
  }
  const tool = /^\/cong-cu\/([a-z0-9-]+)\.html$/.exec(u.pathname);
  if (req.method === 'GET' && tool && TOOLS.includes(tool[1])) return sendPage(req, res, `cong-cu-${tool[1]}.html`, HTML);
  const handler = routes[`${req.method} ${u.pathname}`];
  try {
    if (!handler) throw httpError(404, 'Không tìm thấy.');
    await handler(req, res, u.searchParams);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, (e.status ? e.message : 'Lỗi chương trình: ' + e.message), 'text/plain; charset=utf-8');
    if (!e.status) console.error(e);
  }
});

// Giữ kết nối lâu hơn mặc định 5 giây: điện thoại gửi câu trả lời không phải bắt tay TCP lại trên sóng yếu.
server.keepAliveTimeout = 65000;
server.headersTimeout = 70000;

let PORT = Number(process.env.PORT) || 80;
function listen(port) {
  PORT = port;
  // Đóng cửa sổ đen / Ctrl+C: ghi nốt câu trả lời đang chờ ghi.
  if (!process.listeners('exit').includes(flushPersist)) {
    process.on('exit', flushPersist);
    process.on('exit', () => hotspot.stopWatch());
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => { flushPersist(); process.exit(0); });
  }
  server.once('error', err => {
    if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && port === 80) return listen(8080);
    console.error('Không mở được cổng', port, err.message); process.exit(1);
  });
  server.listen(port, '0.0.0.0', () => {
    for (const dir of Object.values(DIRS)) fs.mkdirSync(dir, { recursive: true });
    assets.installSample(DIRS.lessons);
    resumeSession(); checkFirewall();
    hotspot.start().then(st => { if (st.on) captive.start(port); });
    const local = `http://localhost${port === 80 ? '' : ':' + port}`;
    console.log(`\n  LỚP HỌC CHUNG ${VERSION} — dạy học không cần Internet\n`);
    const lic = license.view();
    console.log(lic.mode === 'licensed' ? `  Bản quyền          : ${lic.to}${lic.org ? ' – ' + lic.org : ''}`
      : lic.mode === 'trial' ? `  Bản dùng thử       : còn ${lic.daysLeft} ngày` : '  Bản quyền          : hết hạn, nhập mã kích hoạt ở màn hình giáo viên');
    console.log(`  Màn hình giáo viên : ${local}/gv`);
    console.log(`  Theo dõi tiến độ   : ${local}/tien-do`);
    console.log(`  Học sinh vào       : ${urls().join('  ') || '(laptop chưa vào Wi-Fi)'}`);
    console.log(settings.remoteTeacher ? `  Mã PIN giáo viên   : ${settings.pin}  (khi mở màn giáo viên từ máy khác)` : '  Màn hình giáo viên : chỉ mở trên laptop này (bật mở từ máy khác ở mục Vào lớp)');
    console.log('\n  Giữ cửa sổ này mở trong suốt giờ học. Đóng cửa sổ là tắt chương trình.\n');
    if (process.platform === 'win32' && !process.env.LOPHOC_NO_BROWSER) execFile('cmd', ['/c', 'start', '', `${local}/gv`], { windowsHide: true }, () => {});
  });
}
if (require.main === module) listen(PORT);
module.exports = { server, listen, hotspot, captive, license, _test: { grade, shuffle, slug, state: () => session, teacherState, studentState, startSession, answer, ranking, games, teacherAuth, issueCookie, migrateSettings, loadSettings, resumeSession, settings, notice: () => notice } };

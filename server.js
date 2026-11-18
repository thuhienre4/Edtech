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
const { execFile } = require('child_process');
const assets = require('./assets');
const progress = require('./progress');
const { createHotspot, HOTSPOT_IP } = require('./hotspot');
const { createCaptive, shouldRedirect, NAME: CAPTIVE_NAME } = require('./captive');

const IS_EXE = (() => { try { return require('node:sea').isSea(); } catch (e) { return false; } })();
const BASE = process.env.LOPHOC_DIR || (IS_EXE ? path.dirname(process.execPath) : __dirname);
const DIRS = { lessons: path.join(BASE, 'BaiGiang'), results: path.join(BASE, 'KetQua'), selfstudy: path.join(BASE, 'TuHoc') };
const SETTINGS_FILE = path.join(BASE, 'cai-dat.json');
const SESSION_FILE = path.join(BASE, 'phien-day-hien-tai.json');
const SCORED = new Set(['quiz', 'tf', 'match', 'order']);
const ASKED = new Set(['quiz', 'tf', 'poll', 'cloud', 'match', 'order']);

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
const settings = Object.assign({ pin: String(1000 + crypto.randomInt(9000)), wifiSsid: '', wifiPass: '', hotspot: '' }, readJSON(SETTINGS_FILE, {}));
writeJSON(SETTINGS_FILE, settings);
const hotspot = createHotspot(settings, () => writeJSON(SETTINGS_FILE, settings), () => broadcast());
const captive = createCaptive(HOTSPOT_IP, () => broadcast());
/* Wi-Fi học sinh cần vào: Wi-Fi lớp do laptop phát khi đang bật, nếu không thì Wi-Fi thầy cô tự nhập. */
const classWifi = () => (hotspot.state.on ? { ssid: settings.hsSsid, pass: settings.hsPass } : { ssid: settings.wifiSsid, pass: settings.wifiPass });
/* Mấy công cụ offline của bản 1.x, mở được ngay trong chương trình. */
const TOOLS = ['quiz-lop-hoc', 'lam-chu-24h-slide', 'quan-ly-24h-hoc-vien', 'dong-ho-lop-zoom', 'phieu-hd8'];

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
  l.slides = l.slides.map(s => Object.assign({ id: uid(), type: 'text', title: '', text: '', image: '', opts: [], ans: 0, time: 0, pairs: [], items: [], note: '' }, s));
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
let session = null;            // { lessonId, lesson, slide, shown, started, students, tokens, resp, reveal, wheel, picked }
function persist() { try { session ? writeJSON(SESSION_FILE, Object.assign({}, session, { lesson: undefined })) : fs.rmSync(SESSION_FILE, { force: true }); } catch (e) { /* bỏ qua */ } }
function resumeSession() {
  const saved = readJSON(SESSION_FILE, null);
  if (!saved || !saved.lessonId || !saved.students) return;
  const lesson = loadLesson(saved.lessonId);
  if (!lesson) return;
  session = Object.assign({ resp: {}, reveal: {}, wheel: {}, picked: {} }, saved, { lesson });
}
function startSession(id) {
  const lesson = loadLesson(id);
  if (!lesson) throw httpError(404, 'Không tìm thấy bài giảng.');
  if (session) saveResults();
  session = { lessonId: lesson.id, lesson, slide: -1, shown: now(), started: now(), students: {}, tokens: {}, resp: {}, reveal: {}, wheel: {}, picked: {} };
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
  persist();
}
function points(studentId) {
  let pts = 0;
  for (const box of Object.values(session.resp)) if (box[studentId] && box[studentId].pts) pts += box[studentId].pts;
  return pts;
}
function ranking() {
  return Object.values(session.students).map(s => ({ id: s.id, name: s.name, pts: points(s.id) }))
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
  if (s.type === 'wheel') out.wheel = session.wheel[s.id] || null;
  return out;
}
function teacherState() {
  const base = { now: now(), urls: urls(), wifi: classWifi(), fw: firewall, netWarn: urls().length ? '' : 'Laptop chưa vào Wi-Fi nào.',
    hotspot: hotspot.view(), captive: hotspot.state.on ? captive.status : null };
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
function studentState(token) {
  if (!session) return { now: now(), session: null };
  const st = session.students[session.tokens[token]];
  if (!st) return { now: now(), session: sessionInfo(), me: null };
  const rank = ranking(), idx = rank.findIndex(r => r.id === st.id);
  const out = { now: now(), session: sessionInfo(), me: { id: st.id, name: st.name, pts: points(st.id), rank: idx + 1, of: rank.length }, top: rank.slice(0, 5) };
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
    if (s.type === 'wheel' && session.wheel[s.id]) { const w = session.wheel[s.id]; v.wheel = { seq: w.seq, name: w.name, at: w.at, me: w.sid === st.id }; }
    out.slide = v;
  } else out.slide = null;
  return out;
}

/* ---------- kết nối thời gian thực (SSE) ---------- */
const clients = new Set();         // { res, kind: 'gv'|'hs', token, sid }
const online = new Set();
function refreshOnline() { online.clear(); for (const c of clients) if (c.sid) online.add(c.sid); }
let pushT = null;
function broadcast() { clearTimeout(pushT); pushT = setTimeout(pushAll, 40); }
function pushAll() {
  refreshOnline();
  const gv = JSON.stringify(teacherState());
  for (const c of clients) {
    const data = c.kind === 'gv' ? gv : JSON.stringify(studentState(c.token));
    try { c.res.write(`data: ${data}\n\n`); } catch (e) { /* đóng sau */ }
  }
}
setInterval(() => { for (const c of clients) { try { c.res.write('event: ping\ndata: 1\n\n'); } catch (e) { } } }, 15000).unref();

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
function fixFirewall() {
  if (process.platform !== 'win32') return;
  const exe = process.execPath.replace(/'/g, "''");
  const cmd = `netsh advfirewall firewall delete rule name=LopHocChung; netsh advfirewall firewall add rule name=LopHocChung dir=in action=allow program='${exe}' enable=yes profile=any; netsh advfirewall firewall add rule name=LopHocChung dir=in action=allow protocol=TCP localport=${PORT} profile=any`;
  firewall.busy = true; broadcast();
  execFile('powershell', ['-NoProfile', '-Command', `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-Command',"${cmd.replace(/"/g, '`"')}"`], { windowsHide: true }, () => {
    firewall.busy = false; checkFirewall();
  });
}

/* ---------- kết quả buổi học ---------- */
function resultRows() {
  const asked = session.lesson.slides.filter(s => ASKED.has(s.type));
  const head = ['STT', 'Họ và tên', 'Vào lớp lúc', 'Tổng điểm', ...asked.map((s, i) => `Câu ${i + 1}: ${clean(s.title, 50)}`)];
  const rows = ranking().map((r, i) => {
    const st = session.students[r.id];
    return [i + 1, r.name, new Date(st.joined).toLocaleTimeString('vi-VN'), r.pts, ...asked.map(s => {
      const a = (session.resp[s.id] || {})[r.id];
      if (!a) return '';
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
const pinOk = (req, pin) => isLocal(req) || String(pin || '') === settings.pin;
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

const routes = {
  'GET /': (req, res) => send(res, 200, assets.page('hs.html'), 'text/html; charset=utf-8'),
  'GET /gv': (req, res) => send(res, 200, assets.page('gv.html'), 'text/html; charset=utf-8'),
  'GET /tien-do': (req, res) => send(res, 200, assets.page('tien-do.html'), 'text/html; charset=utf-8'),
  'GET /common.js': (req, res) => send(res, 200, assets.page('common.js'), 'text/javascript; charset=utf-8'),
  'GET /qrkit.js': (req, res) => send(res, 200, assets.page('qrkit.js'), 'text/javascript; charset=utf-8'),
  'GET /api/check': (req, res, q) => send(res, 200, { ok: pinOk(req, q.get('pin')) }),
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
    const l = session && session.lessonId === q.get('l') ? session.lesson : loadLesson(q.get('l'));
    const s = l && l.slides.find(x => x.id === q.get('s'));
    const m = s && /^data:([^;]+);base64,(.*)$/s.exec(s.image || '');
    if (!m) throw httpError(404, 'Không có ảnh.');
    res.writeHead(200, { 'Content-Type': m[1], 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.end(Buffer.from(m[2], 'base64'));
  },
  'GET /events': (req, res, q) => {
    const kind = q.get('gv') ? 'gv' : 'hs';
    if (kind === 'gv') needPin(req, q.get('pin'));
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const token = q.get('token') || '';
    const c = { res, kind, token, sid: session && session.tokens[token] };
    clients.add(c); broadcast();
    req.on('close', () => { clients.delete(c); broadcast(); });
  },
  'POST /api/s': async (req, res) => {
    const b = await readBody(req, 64 * 1024);
    if (b.type === 'join') {
      if (!session) throw httpError(409, 'Thầy cô chưa mở lớp.');
      const name = clean(b.name, 60);
      if (name.length < 2) throw httpError(400, 'Hãy nhập đầy đủ họ tên.');
      let sid = session.tokens[b.token];
      if (!sid) sid = Object.values(session.students).find(s => s.cid && s.cid === b.cid && s.name === name)?.id;   // vào lại trên cùng máy
      if (!sid) { sid = uid(8); session.students[sid] = { id: sid, name, cid: clean(b.cid, 40), joined: now() }; }
      session.students[sid].name = name;
      const token = uid(16); session.tokens[token] = sid;
      persist(); broadcast();
      return send(res, 200, { token });
    }
    if (b.type === 'answer') {
      if (!session || !session.students[session.tokens[b.token]]) throw httpError(401, 'Buổi học đã kết thúc hoặc bạn đã bị xoá khỏi lớp.');
      answer(session.students[session.tokens[b.token]], b.slide, b.v, Number(b.cms) || 0);
      broadcast();
      return send(res, 200, { ok: true });
    }
    throw httpError(400, 'Thao tác không hợp lệ.');
  },
  'POST /api/t': async (req, res) => {
    const b = await readBody(req); needPin(req, b.pin);
    const t = b.type;
    if (t === 'start') { startSession(b.id); broadcast(); return send(res, 200, { ok: true }); }
    if (t === 'wifi') { settings.wifiSsid = clean(b.ssid, 32); settings.wifiPass = clean(b.pass, 63); writeJSON(SETTINGS_FILE, settings); broadcast(); return send(res, 200, { ok: true }); }
    if (t === 'hotspot') {
      hotspot.set(!!b.on).then(st => (st.on ? captive.start(PORT) : captive.stop()));
      return send(res, 200, { ok: true });
    }
    if (t === 'hotspotSettings') {
      if (process.platform === 'win32') execFile('cmd', ['/c', 'start', 'ms-settings:network-mobilehotspot'], { windowsHide: true }, () => {});
      return send(res, 200, { ok: true });
    }
    if (!session) throw httpError(409, 'Chưa có buổi học nào đang mở.');
    if (t === 'goto') { const v = Math.max(-1, Math.min(session.lesson.slides.length - 1, Number(b.v))); if (v !== session.slide) { session.slide = v; session.shown = now(); } }
    else if (t === 'reveal') { const s = currentSlide(); if (s) session.reveal[s.id] = !!b.v; }
    else if (t === 'resetSlide') { const s = currentSlide(); if (s) { delete session.resp[s.id]; delete session.reveal[s.id]; session.shown = now(); } }
    else if (t === 'spin') {
      const s = currentSlide(); if (!s || s.type !== 'wheel') throw httpError(400, 'Slide này không phải vòng quay.');
      const ids = Object.keys(session.students); if (!ids.length) throw httpError(409, 'Chưa có học sinh nào trong lớp.');
      let picked = session.picked[s.id] || []; let pool = ids.filter(id => !picked.includes(id));
      if (!pool.length) { picked = []; pool = ids; }
      const sid = pool[crypto.randomInt(pool.length)];
      session.picked[s.id] = picked.concat(sid);
      const prev = session.wheel[s.id];
      session.wheel[s.id] = { seq: (prev ? prev.seq : 0) + 1, sid, name: session.students[sid].name, at: now() };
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
function needPin(req, pin) { if (!pinOk(req, pin)) throw httpError(403, 'Mã PIN chưa đúng.'); }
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
  if (req.method === 'GET' && tool && TOOLS.includes(tool[1])) return send(res, 200, assets.page(`cong-cu-${tool[1]}.html`), 'text/html; charset=utf-8');
  const handler = routes[`${req.method} ${u.pathname}`];
  try {
    if (!handler) throw httpError(404, 'Không tìm thấy.');
    await handler(req, res, u.searchParams);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, (e.status ? e.message : 'Lỗi chương trình: ' + e.message), 'text/plain; charset=utf-8');
    if (!e.status) console.error(e);
  }
});

let PORT = Number(process.env.PORT) || 80;
function listen(port) {
  PORT = port;
  server.once('error', err => {
    if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && port === 80) return listen(8080);
    console.error('Không mở được cổng', port, err.message); process.exit(1);
  });
  server.listen(port, '0.0.0.0', () => {
    for (const dir of Object.values(DIRS)) fs.mkdirSync(dir, { recursive: true });
    if (!listLessons().length) assets.installSample(DIRS.lessons);
    resumeSession(); checkFirewall();
    hotspot.start().then(st => { if (st.on) captive.start(port); });
    const local = `http://localhost${port === 80 ? '' : ':' + port}`;
    console.log('\n  LỚP HỌC CHUNG 2.0 — dạy học không cần Internet\n');
    console.log(`  Màn hình giáo viên : ${local}/gv`);
    console.log(`  Theo dõi tiến độ   : ${local}/tien-do`);
    console.log(`  Học sinh vào       : ${urls().join('  ') || '(laptop chưa vào Wi-Fi)'}`);
    console.log(`  Mã PIN giáo viên   : ${settings.pin}  (khi mở màn giáo viên từ máy khác)`);
    console.log('\n  Giữ cửa sổ này mở trong suốt giờ học. Đóng cửa sổ là tắt chương trình.\n');
    if (process.platform === 'win32' && !process.env.LOPHOC_NO_BROWSER) execFile('cmd', ['/c', 'start', '', `${local}/gv`], { windowsHide: true }, () => {});
  });
}
if (require.main === module) listen(PORT);
module.exports = { server, listen, hotspot, captive, _test: { grade, shuffle, slug, state: () => session, teacherState, studentState, startSession, answer, ranking } };

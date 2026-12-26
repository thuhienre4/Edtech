/* Tiến độ học sinh qua các buổi học và bài tự học.
 *
 * KetQua/tien-do.json giữ một bản ghi cho mỗi buổi học (lúc kết thúc / xuất kết quả) và mỗi bài tự học học sinh
 * gửi về. Học sinh được nhận ra theo họ tên (không cần tài khoản), so khớp không phân biệt hoa thường và dấu cách.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const FILE = 'tien-do.json';
const keyOf = name => String(name || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

function load(dir) { try { return JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8')); } catch (e) { return { records: [] }; } }
function save(dir, data) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, FILE), tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

/* Một buổi dạy trên lớp: thay bản ghi cũ của cùng buổi (xuất nhiều lần chỉ tính một). */
function recordSession(dir, session, ranking, SCORED, ASKED) {
  const data = load(dir);
  const asked = session.lesson.slides.filter(s => ASKED.has(s.type));
  const scored = asked.filter(s => SCORED.has(s.type));
  const students = ranking.map(r => {
    const answers = scored.map(s => (session.resp[s.id] || {})[r.id]);
    return {
      key: keyOf(r.name), name: r.name, pts: r.pts,
      answered: asked.filter(s => (session.resp[s.id] || {})[r.id]).length, asked: asked.length,
      correct: answers.filter(a => a && a.ok).length, scored: scored.length, tried: answers.filter(Boolean).length,
      wrong: scored.filter((s, i) => answers[i] && !answers[i].ok).map(s => s.title),
    };
  });
  const record = {
    id: `lop-${session.started}`, kind: 'class', lessonId: session.lessonId, lesson: session.lesson.title, at: session.started, students,
    questions: scored.map(s => {
      const list = Object.values(session.resp[s.id] || {});
      return { title: s.title, n: list.length, right: list.filter(a => a.ok).length };
    }),
  };
  data.records = data.records.filter(r => r.id !== record.id).concat(record);
  save(dir, data);
}

/* Một bài tự học học sinh gửi về (qua Wi-Fi lớp hoặc file kết quả). */
function recordSelfStudy(dir, sub) {
  const data = load(dir);
  const id = `tu-hoc-${keyOf(sub.name)}-${sub.lessonId}-${sub.finishedAt}`;
  if (data.records.some(r => r.id === id)) return false;
  data.records.push({
    id, kind: 'self', lessonId: sub.lessonId, lesson: sub.lesson, at: sub.finishedAt,
    students: [{ key: keyOf(sub.name), name: sub.name, pts: sub.pts, answered: sub.answered, asked: sub.asked, correct: sub.correct,
      scored: sub.scored, tried: sub.tried ?? sub.scored, wrong: sub.wrong || [] }],
    questions: [],
  });
  save(dir, data);
  return true;
}

function summary(dir) {
  const data = load(dir), people = {}, lessons = {};
  for (const r of data.records.sort((a, b) => a.at - b.at)) {
    const l = lessons[r.lessonId + r.kind] = lessons[r.lessonId + r.kind] || { lesson: r.lesson, kind: r.kind, times: 0, learners: 0, right: 0, tried: 0, hard: {} };
    l.times++;
    for (const s of r.students) {
      // Accuracy counts the scored questions the student actually answered; unanswered ones show in participation.
      const tried = s.tried ?? s.scored ?? 0;
      const p = people[s.key] = people[s.key] || { name: s.name, classes: 0, self: 0, pts: 0, correct: 0, tried: 0, answered: 0, asked: 0, last: 0, wrong: {}, history: [] };
      p.name = s.name; p[r.kind === 'self' ? 'self' : 'classes']++; p.pts += s.pts || 0; p.correct += s.correct || 0; p.tried += tried;
      p.answered += s.answered || 0; p.asked += s.asked || 0; p.last = Math.max(p.last, r.at);
      (s.wrong || []).forEach(t => { p.wrong[t] = (p.wrong[t] || 0) + 1; l.hard[t] = (l.hard[t] || 0) + 1; });
      p.history.push({ at: r.at, kind: r.kind, lesson: r.lesson, pts: s.pts, correct: s.correct, scored: tried });
      l.learners++; l.right += s.correct || 0; l.tried += tried;
    }
  }
  const pct = (a, b) => (b ? Math.round(a / b * 100) : null);
  return {
    students: Object.values(people).map(p => ({
      name: p.name, classes: p.classes, self: p.self, pts: p.pts, accuracy: pct(p.correct, p.tried), participation: pct(p.answered, p.asked), last: p.last,
      weak: Object.entries(p.wrong).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => ({ title: t, n })),
      history: p.history.slice(-12),
    })).sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101) || a.name.localeCompare(b.name, 'vi')),
    lessons: Object.values(lessons).map(l => ({ lesson: l.lesson, kind: l.kind, times: l.times, learners: l.learners, accuracy: pct(l.right, l.tried),
      hard: Object.entries(l.hard).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => ({ title: t, n })) })),
    records: data.records.length,
  };
}

/* Ô CSV/Excel an toàn: chữ bắt đầu bằng = + - @ (hoặc tab, xuống dòng) bị Excel hiểu là công thức,
 * nên thêm dấu ' phía trước. Số thật (kể cả điểm âm, "+600") giữ nguyên. */
const NUMERIC = /^[+-]?\d+(?:[.,]\d+)?$/;
const excelSafe = x => { const t = String(x == null ? '' : x); return !NUMERIC.test(t) && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t; };
const csvCell = x => `"${excelSafe(x).replace(/"/g, '""')}"`;

function summaryCSV(dir) {
  const s = summary(dir);
  const rows = [['Họ và tên', 'Buổi học trên lớp', 'Bài tự học', 'Tổng điểm', 'Tỉ lệ đúng %', 'Tham gia trả lời %', 'Lần học gần nhất', 'Câu hay sai']]
    .concat(s.students.map(p => [p.name, p.classes, p.self, p.pts, p.accuracy ?? '', p.participation ?? '', p.last ? new Date(p.last).toLocaleString('vi-VN') : '',
      p.weak.map(w => `${w.title} (${w.n})`).join('; ')]));
  return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
}

/* ---------- bài tự học: một file HTML chạy offline trên điện thoại ---------- */
function selfStudyHTML(assets, lesson, sendTo) {
  const slides = lesson.slides.map(s => {
    const out = { id: s.id, type: s.type, title: s.title, text: s.text, image: s.image || '', note: '' };
    if (s.type === 'quiz' || s.type === 'tf' || s.type === 'poll') { out.opts = s.opts; out.ans = s.ans; }
    if (s.type === 'match') out.pairs = s.pairs;
    if (s.type === 'order') out.items = s.items;
    return out;
  }).filter(s => !['wheel', 'race', 'react', 'reveal'].includes(s.type));   // vòng quay và trò chơi khởi động chỉ chơi trên lớp
  const data = { id: lesson.id, title: lesson.title, subject: lesson.subject || '', author: lesson.author || '', slides, sendTo, made: Date.now() };
  // File chạy offline trên điện thoại: nhúng luôn phần đa ngôn ngữ (dùng hàm thay thế để ký tự $ trong mã không bị hiểu nhầm).
  const i18n = (assets.page('i18n.js') + '\n' + assets.page('i18n-en.js')).replace(/<\/script/gi, '<\\/script');
  return assets.page('tu-hoc.html').replace('/*__I18N__*/', () => i18n)
    .replace('/*__BAI_HOC__*/null', () => JSON.stringify(data).replace(/</g, '\\u003c'));
}

/* Giới hạn gửi bài tự học: mỗi máy SUBMIT_MAX lần trong SUBMIT_WINDOW, cả lớp tối đa DAY_MAX file mỗi ngày,
 * để một máy không làm đầy ổ đĩa laptop bằng hàng nghìn bài giả. */
const SUBMIT_MAX = 20, SUBMIT_WINDOW = 10 * 60000, DAY_MAX = 2000;

function routes({ DIRS, needPin, readBody, send, httpError, loadLesson, assets, slug, clean, isTeacher, teaching, ipOf, isLocal }) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  const recent = new Map();                 // IP → các lần gửi trong 10 phút gần nhất
  const today = { day: '', n: 0 };
  const dayOf = t => new Date(t).toDateString();
  function countToday() {                   // đếm file TuHoc của hôm nay một lần, sau đó cộng dần
    const d = dayOf(Date.now());
    if (today.day === d) return today.n;
    let n = 0;
    try { for (const f of fs.readdirSync(DIRS.selfstudy)) { try { if (dayOf(fs.statSync(path.join(DIRS.selfstudy, f)).mtimeMs) === d) n++; } catch (e) { /* bỏ qua */ } } } catch (e) { /* chưa có thư mục */ }
    Object.assign(today, { day: d, n });
    return n;
  }
  function limitSubmit(req) {
    const tooMany = () => Object.assign(httpError(429, 'Gửi quá nhiều lần. Thử lại sau ít phút.'), { extra: cors });
    if (countToday() >= DAY_MAX) throw Object.assign(httpError(429, 'Hôm nay đã nhận đủ số bài tự học. Gửi lại vào ngày mai.'), { extra: cors });
    if (isLocal && isLocal(req)) return;
    const ip = ipOf ? ipOf(req) : '', t = Date.now(), list = (recent.get(ip) || []).filter(x => x > t - SUBMIT_WINDOW);
    if (list.length >= SUBMIT_MAX) { recent.set(ip, list); throw tooMany(); }
    recent.set(ip, list.concat(t));
    if (recent.size > 5000) for (const [k, v] of recent) if (!v.some(x => x > t - SUBMIT_WINDOW)) recent.delete(k);
  }
  function storeSubmission(b) {
    const sub = {
      name: clean(b.name, 60), lessonId: clean(b.lessonId, 40), lesson: clean(b.lesson, 150), finishedAt: Number(b.finishedAt) || Date.now(),
      pts: Number(b.pts) || 0, answered: Number(b.answered) || 0, asked: Number(b.asked) || 0, correct: Number(b.correct) || 0, scored: Number(b.scored) || 0,
      tried: b.tried == null ? undefined : Number(b.tried) || 0,
      wrong: (Array.isArray(b.wrong) ? b.wrong : []).map(t => clean(t, 150)).slice(0, 50),
    };
    if (sub.name.length < 2 || !sub.lessonId) throw httpError(400, 'Kết quả tự học thiếu họ tên hoặc bài học.');
    fs.mkdirSync(DIRS.selfstudy, { recursive: true });
    const file = path.join(DIRS.selfstudy, `${slug(sub.name)}_${slug(sub.lesson)}_${sub.finishedAt}.json`);
    if (!fs.existsSync(file) && today.day === dayOf(Date.now())) today.n++;
    fs.writeFileSync(file, JSON.stringify(sub, null, 1));
    return recordSelfStudy(DIRS.results, sub);
  }
  return {
    'GET /api/progress': (req, res, q) => { needPin(req, q.get('pin')); send(res, 200, summary(DIRS.results)); },
    'GET /api/progress.csv': (req, res, q) => {
      needPin(req, q.get('pin'));
      send(res, 200, summaryCSV(DIRS.results), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="tien-do-hoc-sinh.csv"' });
    },
    /* Giáo viên tải bài tự học để gửi qua Zalo. Học sinh cũng tải được (không cần PIN), nhưng KHÔNG tải được bài
     * đang dạy trên lớp: file tự học có sẵn đáp án, tải giữa giờ là biết trước đáp án câu sắp hỏi. */
    'GET /api/selfstudy': (req, res, q) => {
      const l = loadLesson(q.get('id'));
      if (!l) throw httpError(404, 'Không tìm thấy bài giảng.');
      if (teaching && teaching() === l.id && !(isTeacher && isTeacher(req, q.get('pin') || ''))) {
        throw httpError(409, 'Bài tự học sẽ tải được sau khi thầy cô kết thúc buổi học.');
      }
      const host = req.headers.host || '';
      const sendTo = host && !/^localhost|^127\./.test(host) ? [`http://${host}/api/selfstudy/submit`] : [];
      send(res, 200, selfStudyHTML(assets, l, sendTo.concat(q.getAll('to'))), 'text/html; charset=utf-8',
        { 'Content-Disposition': `attachment; filename="tu-hoc-${slug(l.title)}.html"` });
    },
    'OPTIONS /api/selfstudy/submit': (req, res) => { res.writeHead(204, cors); res.end(); },
    'POST /api/selfstudy/submit': async (req, res) => {
      limitSubmit(req);                     // chặn trước khi đọc dữ liệu
      const b = await readBody(req, 256 * 1024);
      const added = storeSubmission(b);
      send(res, 200, { ok: true, added }, 'application/json; charset=utf-8', cors);
    },
    /* Giáo viên nhập file kết quả (.json) học sinh gửi qua Zalo / USB. */
    'POST /api/selfstudy/import': async (req, res) => {
      const b = await readBody(req); needPin(req, b.pin);
      let added = 0;
      for (const item of Array.isArray(b.results) ? b.results : []) if (storeSubmission(item)) added++;
      send(res, 200, { added });
    },
  };
}

module.exports = { recordSession, recordSelfStudy, summary, summaryCSV, selfStudyHTML, routes, keyOf, csvCell, excelSafe };

/* Kiểm tra trọn một buổi học trên máy chủ thật (cổng ngẫu nhiên, thư mục dữ liệu tạm). Chạy: node --test test/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lophoc-'));
process.env.LOPHOC_DIR = dir;
process.env.LOPHOC_NO_BROWSER = '1';
const app = require('../server.js');

let base = '';
const call = async (method, url, body, headers = {}) => {
  const r = await fetch(base + url, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data = text; try { data = JSON.parse(text); } catch (e) { /* văn bản */ }
  return { status: r.status, data, text, headers: r.headers };
};

test.before(async () => {
  await new Promise(resolve => { app.server.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${app.server.address().port}`;
  fs.mkdirSync(path.join(dir, 'BaiGiang'), { recursive: true });
  require('../assets').installSample(path.join(dir, 'BaiGiang'));
});
test.after(() => { app.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('library lists the sample lesson and pages are served', async () => {
  const lib = await call('GET', '/api/lessons');
  assert.equal(lib.status, 200);
  assert.equal(lib.data.lessons[0].id, 'mau24h01');
  for (const p of ['/', '/gv', '/tien-do', '/common.js', '/qrkit.js']) assert.equal((await call('GET', p)).status, 200, p);
});

test('a full class: join, answer, reveal, score, end, results and progress', async () => {
  assert.equal((await call('POST', '/api/t', { type: 'start', id: 'mau24h01' })).status, 200);
  const join = await call('POST', '/api/s', { type: 'join', name: 'Nguyễn Văn An', cid: 'c1' });
  assert.equal(join.status, 200);
  const join2 = await call('POST', '/api/s', { type: 'join', name: 'Trần Thị Bình', cid: 'c2' });

  const lesson = (await call('GET', '/api/lesson?id=mau24h01')).data;
  const qi = lesson.slides.findIndex(s => s.type === 'quiz');
  const quiz = lesson.slides[qi];
  await call('POST', '/api/t', { type: 'goto', v: qi });

  // students do not see the answer before reveal
  let st = app._test.studentState(join.data.token);
  assert.equal(st.slide.type, 'quiz');
  assert.equal(st.slide.ans, undefined);
  assert.equal(st.slide.result, undefined);

  assert.equal((await call('POST', '/api/s', { type: 'answer', token: join.data.token, op: 'a', slide: quiz.id, v: quiz.ans, cms: 2000 })).status, 200);
  await call('POST', '/api/s', { type: 'answer', token: join2.data.token, op: 'b', slide: quiz.id, v: (quiz.ans + 1) % quiz.opts.length, cms: 1000 });
  // the first answer counts; a second one is ignored
  await call('POST', '/api/s', { type: 'answer', token: join2.data.token, op: 'c', slide: quiz.id, v: quiz.ans, cms: 1000 });

  const gv = app._test.teacherState();
  assert.equal(gv.slide.result.n, 2);
  assert.equal(gv.students.length, 2);

  await call('POST', '/api/t', { type: 'reveal', v: true });
  st = app._test.studentState(join.data.token);
  assert.equal(st.slide.result.ans, quiz.ans);
  assert.equal(st.slide.mine.ok, true);
  assert.ok(st.me.pts > 500 && st.me.pts <= 1000);
  assert.equal(st.me.rank, 1);
  assert.equal(app._test.studentState(join2.data.token).slide.mine.ok, false);
  // answers after reveal are refused
  assert.equal((await call('POST', '/api/s', { type: 'answer', token: join2.data.token, op: 'd', slide: quiz.id, v: 0 })).status, 409);

  const end = await call('POST', '/api/t', { type: 'end' });
  assert.match(end.data.file, /KetQua/);
  const csv = fs.readFileSync(path.join(dir, end.data.file), 'utf8');
  assert.match(csv, /Nguyễn Văn An/);
  assert.match(csv, /Đúng \(\+/);
  assert.equal((await call('POST', '/api/s', { type: 'answer', token: join.data.token, op: 'e', slide: quiz.id, v: 0 })).status, 401);

  const prog = (await call('GET', '/api/progress')).data;
  const an = prog.students.find(s => s.name === 'Nguyễn Văn An');
  assert.equal(an.classes, 1);
  assert.equal(an.accuracy, 100);
  const binh = prog.students.find(s => s.name === 'Trần Thị Bình');
  assert.equal(binh.accuracy, 0);
  assert.equal(binh.weak[0].title, quiz.title);
  assert.equal(prog.students[0].name, 'Trần Thị Bình');      // lowest accuracy first
});

test('self-study file works offline and its results reach the progress board', async () => {
  const page = await call('GET', '/api/selfstudy?id=mau24h01');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-disposition'), /tu-hoc-/);
  assert.ok(!page.text.includes('/*__BAI_HOC__*/null'));
  assert.ok(!/src="https?:/.test(page.text), 'no external resources');
  assert.ok(page.text.includes('"sendTo":[]'), 'a file made on the laptop itself has no class address to send to');
  const sub = { name: 'nguyễn văn  an', lessonId: 'mau24h01', lesson: 'Bài mẫu', finishedAt: 1, pts: 3000, answered: 5, asked: 6, correct: 3, scored: 4, wrong: ['Câu khó'] };
  assert.equal((await call('POST', '/api/selfstudy/submit', sub, { 'Content-Type': 'text/plain' })).data.added, true);
  assert.equal((await call('POST', '/api/selfstudy/submit', sub)).data.added, false);           // same submission once
  assert.equal((await call('POST', '/api/selfstudy/import', { results: [Object.assign({}, sub, { finishedAt: 2 })] })).data.added, 1);
  const an = (await call('GET', '/api/progress')).data.students.find(s => s.name.toLowerCase().includes('văn'));
  assert.equal(an.self, 2);                                   // matched to the same student despite case/spaces
  assert.equal(an.classes, 1);
  assert.ok((await call('GET', '/api/progress.csv')).text.includes('Bài tự học'));
});

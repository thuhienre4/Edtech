/* Kiểm tra các lỗi gian lận / bảo mật đã sửa ở bản 2.0.2 (máy chủ thật, cổng ngẫu nhiên, thư mục dữ liệu tạm).
 * Học sinh được giả lập bằng tiêu đề X-Test-Remote: <IP> — chỉ có tác dụng khi LOPHOC_TEST_REMOTE=1 và chạy bằng node.
 * Chạy: node --test test/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lophoc-an-toan-'));
process.env.LOPHOC_DIR = dir;
process.env.LOPHOC_NO_BROWSER = '1';
process.env.LOPHOC_TEST_REMOTE = '1';
process.env.LOPHOC_TRIAL_FILE = path.join(dir, 'appdata', 'trial.json');
const app = require('../server.js');
const progress = require('../progress');

let base = '', port = 0;
/* Gọi máy chủ bằng http thô để đặt được Host / Origin / Content-Type tuỳ ý. */
function raw(method, url, { body, headers = {}, ip } = {}) {
  const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const h = Object.assign({ Host: `127.0.0.1:${port}` }, data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}, headers);
  if (ip) h['X-Test-Remote'] = ip;
  return new Promise(resolve => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers: h }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch (e) { /* văn bản */ } resolve({ status: res.statusCode, text, data: json, headers: res.headers }); });
      res.on('error', () => resolve({ status: 0, text: '' }));
    });
    req.on('error', e => resolve({ status: 0, text: '', error: e }));
    if (data) req.write(data);
    req.end();
  });
}
const T = b => raw('POST', '/api/t', { body: b });                                   // giáo viên trên laptop
const HS = (ip, b) => raw('POST', '/api/s', { body: b, ip });                         // điện thoại học sinh
const join = (ip, name, extra = {}) => HS(ip, Object.assign({ type: 'join', name, cid: 'c-' + ip + name }, extra));
const IMG = 'data:image/png;base64,iVBORw0KGgo=';

const lesson = { title: 'Bài kiểm tra an toàn', slides: [
  { id: 'a-quiz', type: 'quiz', title: 'Thủ đô?', opts: ['Hà Nội', 'Huế', 'Đà Nẵng'], ans: 0, time: 20 },
  { id: 'a-tf', type: 'tf', title: 'Trái đất tròn', ans: 0, time: 10 },
  { id: 'a-poll', type: 'poll', title: 'Thích môn nào?', opts: ['Toán', 'Văn'] },
  { id: 'a-match', type: 'match', title: 'Ghép', pairs: [['1', 'một'], ['2', 'hai'], ['3', 'ba']] },
  { id: 'a-order', type: 'order', title: 'Xếp', items: ['a', 'b', 'c'] },
  { id: 'a-reveal', type: 'reveal', title: 'Đoán', word: 'Bí mật', image: IMG, pairs: [['Câu 1?', 'đúng'], ['Câu 2?', 'đúng']] },
  { id: 'a-cloud', type: 'cloud', title: 'Một từ' },
] };
let LID = '', OTHER = '';

test.before(async () => {
  await new Promise(resolve => { app.server.listen(0, '127.0.0.1', resolve); });
  port = app.server.address().port; base = `http://127.0.0.1:${port}`;
  fs.mkdirSync(path.join(dir, 'BaiGiang'), { recursive: true });
  require('../assets').installSample(path.join(dir, 'BaiGiang'));
  LID = (await raw('POST', '/api/lesson', { body: { action: 'save', lesson } })).data.id;
  OTHER = (await raw('POST', '/api/lesson', { body: { action: 'save', lesson: { title: 'Bài khác', slides: [{ id: 'o-1', type: 'text', title: 'Ảnh', image: IMG }] } } })).data.id;
});
test.after(() => { app.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const goto = id => T({ type: 'goto', v: lesson.slides.findIndex(s => s.id === id) });

test('1. học sinh không tải được bài tự học của bài đang dạy; giáo viên vẫn tải được', async () => {
  assert.equal((await T({ type: 'start', id: LID })).status, 200);
  const hs = await raw('GET', `/api/selfstudy?id=${LID}`, { ip: '10.1.0.2' });
  assert.equal(hs.status, 409);
  assert.match(hs.text, /sau khi thầy cô kết thúc buổi học/);
  assert.ok(!hs.text.includes('"ans"'), 'không lộ đáp án');
  assert.equal((await raw('GET', `/api/selfstudy?id=${LID}`)).status, 200, 'laptop giáo viên tải bình thường');
  assert.equal((await raw('GET', `/api/selfstudy?id=${OTHER}`, { ip: '10.1.0.2' })).status, 200, 'bài không đang dạy vẫn tải được');
  await T({ type: 'end' });
  assert.equal((await raw('GET', `/api/selfstudy?id=${LID}`, { ip: '10.1.0.2' })).status, 200, 'kết thúc buổi học rồi thì tải được');
});

test('2. máy chủ chỉ nhận câu trả lời cho slide đang chiếu, đúng kiểu, trong thời gian cho phép', async () => {
  await T({ type: 'start', id: LID });
  const a = (await join('10.2.0.1', 'Nguyễn An')).data.token;
  const b = (await join('10.2.0.2', 'Trần Bình')).data.token;
  const c = (await join('10.2.0.3', 'Lê Chi')).data.token;
  const ans = (tok, slide, v, cms) => HS('10.2.0.9', { type: 'answer', token: tok, slide, v, cms });
  await goto('a-quiz');
  assert.equal((await ans(a, 'a-tf', 0, 0)).status, 409, 'slide không đang chiếu');
  for (const v of [3, -1, 1.5, '0', null, [0]]) assert.equal((await ans(a, 'a-quiz', v, 0)).status, 400, 'đáp án lạ: ' + JSON.stringify(v));
  // gửi cms=0 ở giây thứ 15 không được 1000 điểm
  const ses = app._test.state();
  ses.shown = Date.now() - 15000;
  assert.equal((await ans(a, 'a-quiz', 0, 0)).status, 200);
  const pa = ses.resp['a-quiz'][ses.tokens[a]].pts;
  assert.ok(pa < 1000 && pa <= 705 && pa >= 690, 'điểm tính theo thời gian máy chủ đo (15 s − 3 s bù trễ): ' + pa);
  // trả lời nhanh thật vẫn được điểm cao (điện thoại đo 1,2 s, máy chủ thấy 2 s do mạng chậm)
  ses.shown = Date.now() - 2000;
  assert.equal((await ans(b, 'a-quiz', 0, 1200)).status, 200);
  assert.ok(ses.resp['a-quiz'][ses.tokens[b]].pts >= 960);
  // hết giờ (20 s + 3 s bù trễ) thì không nhận
  ses.shown = Date.now() - 24000;
  const late = await ans(c, 'a-quiz', 0, 100);
  assert.equal(late.status, 409); assert.match(late.text, /hết giờ/);
  assert.equal(ses.resp['a-quiz'][ses.tokens[c]], undefined);

  await goto('a-poll');
  assert.equal((await ans(a, 'a-poll', 2, 0)).status, 400);
  assert.equal((await ans(a, 'a-poll', 1, 0)).status, 200);
  await goto('a-match');
  assert.equal((await ans(a, 'a-match', [0, 1], 0)).status, 400, 'thiếu cặp');
  assert.equal((await ans(a, 'a-match', [0, 1, 7], 0)).status, 400, 'số ngoài phạm vi');
  assert.equal((await ans(a, 'a-match', 'abc', 0)).status, 400);
  assert.equal((await ans(a, 'a-match', [0, 1, 2], 0)).status, 200);
  await goto('a-order');
  assert.equal((await ans(b, 'a-order', [2, 1, 0, 3], 0)).status, 400);
  assert.equal((await ans(b, 'a-order', [2, 1, 0], 0)).status, 200);
  await T({ type: 'end' });
});

test('2b. điện thoại bỏ câu trả lời bị từ chối 409 khỏi hàng đợi gửi lại', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'hs.html'), 'utf8');
  const flush = /async function flush\(\)[\s\S]*?\n {2}Q\.busy=false/.exec(html)[0];
  assert.match(flush, /e\.status&&e\.status<500\)\{Q\.list\.shift\(\)/, '4xx (gồm 409) bị bỏ, không gửi lại mãi');
});

test('3. ảnh "Lật ô bí mật" không lấy được qua /img trước khi công bố; ảnh bài khác chỉ giáo viên xem', async () => {
  await T({ type: 'start', id: LID });
  const tok = (await join('10.3.0.1', 'Phạm Dung')).data.token;
  await goto('a-reveal');
  const url = app._test.teacherState().slide.img;
  assert.match(url, /^\/img\?/);
  assert.equal(app._test.studentState(tok).slide.img, '');
  assert.equal((await raw('GET', url)).status, 200, 'giáo viên xem được (ảnh vào bộ nhớ đệm)');
  assert.equal((await raw('GET', url, { ip: '10.3.0.1' })).status, 404, 'học sinh đoán địa chỉ cũng không lấy được, kể cả khi ảnh đã trong bộ nhớ');
  const otherUrl = `/img?l=${OTHER}&s=o-1&v=${IMG.length}`;
  assert.equal((await raw('GET', otherUrl, { ip: '10.3.0.1' })).status, 404, 'ảnh bài không đang dạy');
  assert.equal((await raw('GET', otherUrl)).status, 200);
  await T({ type: 'game', op: 'word' });                               // công bố từ khoá
  assert.equal((await raw('GET', url, { ip: '10.3.0.1' })).status, 200, 'đã công bố thì học sinh xem được');
  await T({ type: 'end' });
});

test('4. tên "=1+1" không thành công thức trong file CSV; điểm số giữ nguyên', async () => {
  const { csvCell } = progress;
  assert.equal(csvCell('=1+1'), `"'=1+1"`);
  for (const x of ['+cmd', '-x', '@SUM(A1)', '\tx', '\rx']) assert.equal(csvCell(x)[1], "'", JSON.stringify(x));
  assert.equal(csvCell(-5), '"-5"'); assert.equal(csvCell('-12'), '"-12"'); assert.equal(csvCell('+600'), '"+600"');
  assert.equal(csvCell('Nói "xin chào"'), '"Nói ""xin chào"""');
  await T({ type: 'start', id: LID });
  const tok = (await join('10.4.0.1', '=1+1')).data.token;
  await goto('a-poll');
  await HS('10.4.0.1', { type: 'answer', token: tok, slide: 'a-poll', v: 0 });
  const end = await T({ type: 'end' });
  const csv = fs.readFileSync(path.join(dir, end.data.file), 'utf8');
  assert.ok(csv.includes(`"'=1+1"`), csv);
  assert.ok(!/(^|,)"=1\+1"/m.test(csv));
  const sum = await raw('GET', '/api/progress.csv');
  assert.ok(sum.text.includes(`"'=1+1"`));
});

test('5. mã bài "../x" không ghi ra ngoài thư mục BaiGiang; bài mẫu và file chép tay vẫn mở được', async () => {
  const { validId } = app._test;
  for (const bad of ['../x', '..\\x', 'a/b', 'C:x', '', 'bài 1', 'x'.repeat(61), 5]) assert.equal(validId(bad), false, String(bad));
  const lib = (await raw('GET', '/api/lessons')).data.lessons;
  for (const l of lib) assert.ok(validId(l.id), 'bài mẫu ' + l.id);
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'mau-trong')).filter(n => n.endsWith('.lophoc'))) {
    assert.ok(validId(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'mau-trong', f), 'utf8')).id), f);
  }
  const before = fs.readdirSync(dir).sort();
  const r = await raw('POST', '/api/lesson', { body: { action: 'save', lesson: { id: '../x', title: 'Ra ngoài', slides: [] } } });
  assert.equal(r.status, 200); assert.ok(validId(r.data.id)); assert.notEqual(r.data.id, '../x');
  const r2 = await raw('POST', '/api/lesson', { body: { action: 'import', lesson: { id: '../../cai-dat', title: 'Ghi đè', slides: [] } } });
  assert.ok(validId(r2.data.id));
  assert.deepEqual(fs.readdirSync(dir).sort(), before, 'không có file mới ngoài BaiGiang');
  assert.ok(fs.existsSync(path.join(dir, 'BaiGiang', r.data.id + '.lophoc')));
  assert.equal((await raw('GET', '/api/lesson?id=' + encodeURIComponent('../cai-dat'))).status, 404);
  assert.equal((await raw('GET', '/api/lesson?id=' + encodeURIComponent('../BaiGiang/' + r.data.id))).status, 404);
  await raw('POST', '/api/lesson', { body: { action: 'delete', id: '../cai-dat' } });
  assert.ok(fs.existsSync(path.join(dir, 'cai-dat.json')), 'không xoá được file ngoài BaiGiang');
  // file .lophoc chép tay (bản cũ) có mã lạ: được cấp mã mới và vẫn mở được
  fs.writeFileSync(path.join(dir, 'BaiGiang', 'Bài của cô Lan.lophoc'), JSON.stringify({ id: 'bài cô Lan', title: 'Bài của cô Lan', slides: [{ type: 'text', title: 'Chào' }] }));
  fs.writeFileSync(path.join(dir, 'BaiGiang', 'khong-co-ma.lophoc'), JSON.stringify({ title: 'Không có mã', slides: [] }));
  const lib2 = (await raw('GET', '/api/lessons')).data.lessons;
  for (const t of ['Bài của cô Lan', 'Không có mã']) {
    const l = lib2.find(x => x.title === t);
    assert.ok(l && validId(l.id), t);
    assert.equal((await raw('GET', '/api/lesson?id=' + l.id)).data.title, t);
  }
});

test('6. chống CSRF và DNS rebinding: chỉ JSON, chỉ tên miền của laptop', async () => {
  const txt = await raw('POST', '/api/t', { body: JSON.stringify({ type: 'dismiss' }), headers: { 'Content-Type': 'text/plain' } });
  assert.equal(txt.status, 415);
  for (const p of ['/api/lesson', '/api/fixnet', '/api/selfstudy/import', '/api/check']) {
    assert.equal((await raw('POST', p, { body: '{}', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 415, p);
  }
  const evil = { Host: 'evil.example' };
  assert.equal((await raw('GET', '/api/lessons', { headers: evil })).status, 403);
  assert.equal((await raw('GET', '/events?gv=1', { headers: evil })).status, 403);
  assert.equal((await raw('GET', '/api/progress', { headers: evil })).status, 403);
  assert.equal((await raw('POST', '/api/t', { body: { type: 'dismiss' }, headers: evil })).status, 403);
  assert.equal((await raw('POST', '/api/t', { body: { type: 'dismiss' }, headers: { Origin: 'http://evil.example' } })).status, 403);
  assert.equal((await raw('POST', '/api/t', { body: { type: 'dismiss' }, headers: { Origin: 'null' } })).status, 403);
  // laptop mở bằng localhost, IP mạng, 192.168.137.1 hay lophoc.vn đều dùng được như cũ
  const lan = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'));
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`, '192.168.137.1', 'lophoc.vn', 'LOPHOC.VN:80'].concat(lan ? [`${lan.address}:${port}`] : []);
  for (const Host of hosts) {
    assert.equal((await raw('GET', '/api/lessons', { headers: { Host } })).status, 200, Host);
    assert.equal((await raw('POST', '/api/t', { body: { type: 'dismiss' }, headers: { Host, Origin: `http://${Host}` } })).status, 200, Host);
  }
  // trang học sinh và bài tự học gửi về (từ file offline, Origin: null) không bị ảnh hưởng
  assert.equal((await raw('GET', '/', { headers: { Host: 'lophoc.vn' } })).status, 200);
  const sub = await raw('POST', '/api/selfstudy/submit', { body: JSON.stringify({ name: 'Bạn Gửi', lessonId: 'x1', lesson: 'B', finishedAt: 7 }), headers: { 'Content-Type': 'text/plain', Origin: 'null' }, ip: '10.6.0.1' });
  assert.equal(sub.status, 200);
});

test('7. máy lạ chỉ gửi được 8 KB trước khi đăng nhập; laptop và máy đã đăng nhập gửi bài lớn được', async () => {
  const S = app._test.settings;
  const big = { action: 'save', lesson: { title: 'Bài to', slides: [{ type: 'text', title: 'x', text: 'a'.repeat(100 * 1024) }] } };
  assert.equal((await raw('POST', '/api/lesson', { body: big })).status, 200, 'laptop');
  S.remoteTeacher = true;
  try {
    const r = await raw('POST', '/api/lesson', { body: Object.assign({ pin: S.pin }, big), ip: '10.7.0.1' });
    assert.ok(r.status === 413 || r.status === 0, 'máy chưa đăng nhập: ' + r.status);
    const login = await raw('POST', '/api/check', { body: { pin: S.pin }, ip: '10.7.0.1' });
    assert.equal(login.data.ok, true);
    const cookie = String(login.headers['set-cookie']).split(';')[0];
    const ok = await raw('POST', '/api/lesson', { body: big, ip: '10.7.0.1', headers: { Cookie: cookie } });
    assert.equal(ok.status, 200, 'máy đã đăng nhập bằng PIN');
    assert.equal(app._test.bodyLimit({ socket: { remoteAddress: '10.0.0.1' }, headers: {} }), 8 * 1024);
  } finally { S.remoteTeacher = false; }
});

test('8. bảng xếp hạng trên điện thoại không lộ mã học sinh; vào thay tên bạn đang trực tuyến thì thầy cô được nhắc', async () => {
  await T({ type: 'start', id: LID });
  const a = (await join('10.8.0.1', 'Hoàng Giang')).data.token;
  await join('10.8.0.2', 'Vũ Hà');
  await goto('a-poll'); await T({ type: 'reveal', v: true });
  const st = app._test.studentState(a);
  assert.ok(st.top.length >= 2);
  for (const r of st.top) assert.deepEqual(Object.keys(r).sort(), ['me', 'name', 'pts']);
  assert.equal(st.top.filter(r => r.me).length, 1);
  assert.ok(!JSON.stringify(st.top).includes(app._test.state().tokens[a]));
  const hsHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'hs.html'), 'utf8');
  assert.ok(!/r\.id===S\.me\.id/.test(hsHtml) && /r\.me\?'me'/.test(hsHtml));

  // Giang đang mở lớp trên máy mình; một máy khác gõ tên Giang và bấm "Đúng là mình"
  const ctl = new AbortController();
  const sse = fetch(`${base}/events?token=${a}`, { signal: ctl.signal, headers: { 'X-Test-Remote': '10.8.0.1' } }).then(r => r.body.getReader().read()).catch(() => {});
  await new Promise(r => setTimeout(r, 300));
  const ask = (await join('10.8.0.3', 'Hoàng Giang', { cid: 'khac' })).data.ask;
  assert.ok(ask && ask.online);
  assert.equal((await join('10.8.0.3', 'Hoàng Giang', { cid: 'khac', same: ask.id })).status, 200);
  const al = app._test.teacherState().alerts;
  assert.equal(al.length, 1); assert.match(al[0].msg, /Hoàng Giang.*máy khác/);
  for (let i = 0; i < 12; i++) await join('10.8.0.3', 'Hoàng Giang', { cid: 'khac' + i, same: ask.id });
  assert.equal(app._test.teacherState().alerts.length, 10, 'giữ tối đa 10 lời nhắc');
  ctl.abort(); await sse;
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'gv.html'), 'utf8'), /S\.alerts/);
  await T({ type: 'end' });
});

test('9. một máy tối đa 3 tên mỗi buổi; gửi bài tự học có giới hạn; bảng PIN sai được dọn', async () => {
  await T({ type: 'start', id: LID });
  const ip = '10.9.0.1';
  for (const n of ['Một Một', 'Hai Hai', 'Ba Ba']) assert.equal((await join(ip, n)).status, 200, n);
  const fourth = await join(ip, 'Bốn Bốn');
  assert.equal(fourth.status, 429); assert.equal(fourth.text, 'Máy này đã vào lớp với 3 tên. Nhờ thầy cô kiểm tra.');
  assert.equal((await join(ip, 'Một Một')).status, 200, 'vào lại đúng tên mình không tính thêm');
  assert.equal((await join('10.9.0.2', 'Bốn Bốn')).status, 200, 'máy khác không bị ảnh hưởng');
  // thầy cô xoá một tên ảo thì máy đó vào được tên thật
  const fake = Object.values(app._test.state().students).find(s => s.name === 'Ba Ba');
  await T({ type: 'kick', id: fake.id });
  assert.equal((await join(ip, 'Bốn Năm')).status, 200);
  await T({ type: 'end' });

  // gửi bài tự học: 20 lần / 10 phút mỗi máy, lần thứ 21 bị chặn và không ghi file
  const tuhoc = path.join(dir, 'TuHoc'), count = () => (fs.existsSync(tuhoc) ? fs.readdirSync(tuhoc).length : 0);
  const send = i => raw('POST', '/api/selfstudy/submit', { body: JSON.stringify({ name: 'Bạn Spam', lessonId: 'x1', lesson: 'B', finishedAt: 1000 + i }), headers: { 'Content-Type': 'text/plain' }, ip: '10.9.0.50' });
  for (let i = 0; i < 20; i++) assert.equal((await send(i)).status, 200, 'lần ' + (i + 1));
  const n = count();
  const blocked = await send(99);
  assert.equal(blocked.status, 429); assert.equal(count(), n, 'không ghi file');
  assert.equal(blocked.headers['access-control-allow-origin'], '*');
  assert.equal((await raw('POST', '/api/selfstudy/submit', { body: JSON.stringify({ name: 'Bạn Khác', lessonId: 'x1', lesson: 'B', finishedAt: 5 }), headers: { 'Content-Type': 'text/plain' }, ip: '10.9.0.51' })).status, 200);

  // tối đa 2000 file tự học mỗi ngày (kiểm tra trên một thư mục riêng)
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'lophoc-tuhoc-'));
  const DIRS = { selfstudy: path.join(d2, 'TuHoc'), results: path.join(d2, 'KetQua') };
  fs.mkdirSync(DIRS.selfstudy, { recursive: true });
  for (let i = 0; i < 2000; i++) fs.writeFileSync(path.join(DIRS.selfstudy, `f${i}.json`), '{}');
  const httpError = (s, m) => Object.assign(new Error(m), { status: s });
  const routes = progress.routes({ DIRS, needPin() {}, readBody: async () => ({ name: 'Ai Đó', lessonId: 'x', lesson: 'B', finishedAt: 1 }), send() {}, httpError,
    loadLesson() {}, assets: {}, slug: s => String(s).replace(/\W+/g, '-'), clean: s => String(s || '').trim(), ipOf: () => '10.9.9.9', isLocal: () => false });
  await assert.rejects(routes['POST /api/selfstudy/submit']({ headers: {} }, {}), e => e.status === 429);
  assert.equal(fs.readdirSync(DIRS.selfstudy).length, 2000);
  fs.rmSync(d2, { recursive: true, force: true });

  // bảng đếm PIN sai: máy hết khoá quá 1 giờ thì bị xoá
  const { pinFails, sweepPinFails } = app._test, t = Date.now();
  pinFails.set('10.9.1.1', { n: 6, until: t - 2 * 3600000, last: t - 2 * 3600000 });
  pinFails.set('10.9.1.2', { n: 6, until: t + 60000, last: t });
  pinFails.set('10.9.1.3', { n: 2, until: 0, last: t - 30 * 60000 });
  sweepPinFails(t);
  assert.ok(!pinFails.has('10.9.1.1')); assert.ok(pinFails.has('10.9.1.2')); assert.ok(pinFails.has('10.9.1.3'));
  pinFails.clear();
});

test('10. lệnh quyền quản trị chịu được đường dẫn có khoảng trắng, chữ Việt, dấu $ và nháy đơn', async () => {
  const { elevation, firewallScript, psq } = app._test;
  const exe = "C:\\Thầy Cô\\Lớp $học (2025)\\it's\\LopHocChung.exe";
  const ps = firewallScript(exe, 80);
  assert.ok(ps.startsWith(`$exe = 'C:\\Thầy Cô\\Lớp $học (2025)\\it''s\\LopHocChung.exe'`));
  assert.match(ps, /"program=\$exe"/);
  const file = "C:\\Users\\Cô Hà\\AppData\\Local\\Temp\\lophoc-1.ps1";
  const job = elevation(ps, file);
  assert.equal(job.text.charCodeAt(0), 0xfeff, 'UTF-8 có BOM');
  assert.match(job.args.at(-1), /-ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','"C:\\Users\\Cô Hà\\AppData\\Local\\Temp\\lophoc-1\.ps1"'$/);
  assert.ok(!job.args.at(-1).includes('$học'), 'đường dẫn chương trình không nằm trong dòng lệnh');
  if (process.platform === 'win32') {      // PowerShell thật đọc lại đúng đường dẫn từ file .ps1 (không cần quyền quản trị)
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lophoc ps $ Việt-'));
    const out = path.join(work, 'out.txt'), script = path.join(work, 'thu.ps1');
    fs.writeFileSync(script, '\ufeff' + `$exe = ${psq(exe)}\r\n[IO.File]::WriteAllText(${psq(out)}, $exe, [Text.Encoding]::UTF8)\r\n`);
    await new Promise(r => require('child_process').execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true }, r));
    assert.equal(fs.readFileSync(out, 'utf8').replace(/^\ufeff/, ''), exe);
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('11. dùng thử: không làm lại được bằng cách xoá cai-dat.json hay chỉnh lùi đồng hồ; mã đã kích hoạt vẫn chạy', () => {
  const { createLicense, fileStore, sign } = require('../license');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'pem' });
  const DAY = 86400000, t0 = Date.parse('2026-03-01T08:00:00+07:00');
  const trialFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lophoc-trial-')), 'LopHocChung', 'trial.json');
  let t = t0;
  const make = settings => createLicense(settings, () => {}, { publicKey: pub, now: () => t, store: fileStore(trialFile) });

  // cài mới: 30 ngày, bản sao ghi ra ngoài thư mục chương trình
  let s1 = {}; let lic = make(s1);
  assert.deepEqual(lic.view(), { mode: 'trial', daysLeft: 30 });
  assert.equal(JSON.parse(fs.readFileSync(trialFile, 'utf8')).trialStart, t0);

  // 10 ngày sau xoá cai-dat.json (settings mới tinh): vẫn còn 20 ngày, không về 30
  t = t0 + 10 * DAY;
  lic.view();
  let s2 = {}; lic = make(s2);
  assert.equal(s2.trialStart, t0);
  assert.deepEqual(lic.view(), { mode: 'trial', daysLeft: 20 });
  // cai-dat.json bị sửa tay ngày bắt đầu muộn hơn: lấy ngày sớm nhất
  lic = make({ trialStart: t0 + 9 * DAY });
  assert.equal(lic.view().daysLeft, 20);

  // chỉnh lùi đồng hồ 15 ngày: tính như đang ở lần dùng gần nhất
  t = t0 - 5 * DAY;
  lic = make({});
  assert.equal(lic.view().daysLeft, 20);
  // lùi ít (1 ngày, lệch đồng hồ bình thường): dùng giờ máy
  t = t0 + 9 * DAY;
  assert.equal(make({}).view().daysLeft, 21);
  // hết hạn rồi chỉnh lùi về đầu tháng: vẫn hết hạn
  t = t0 + 31 * DAY; make({}).view();
  t = t0 + 1 * DAY;
  assert.equal(make({}).view().mode, 'ended');

  // mã kích hoạt: giữ nguyên định dạng LHC1-, vẫn chạy khi cai-dat.json bị xoá và khi đồng hồ lùi
  t = t0 + 40 * DAY;
  const key = sign({ id: 'k1', to: 'Cô Mai', org: 'THCS Thử', exp: '' }, privateKey);
  assert.ok(key.startsWith('LHC1-'));
  const s3 = {}; lic = make(s3);
  assert.equal(lic.activate(key).ok, true);
  assert.equal(lic.view().mode, 'licensed');
  const s4 = {}; lic = make(s4);
  assert.equal(lic.view().mode, 'licensed', 'mã được giữ ở bản sao');
  assert.equal(s4.license, key);
  t = t0 - 100 * DAY;
  assert.equal(make({ license: key }).view().mode, 'licensed');
  // mã có hạn: chỉnh lùi đồng hồ không kéo dài được hạn
  t = Date.parse('2026-08-10T08:00:00+07:00');
  const exp = sign({ id: 'k2', to: 'Cô Mai', exp: '2026-07-31' }, privateKey);
  assert.equal(make({ license: exp }).view().mode, 'expired');
  t = Date.parse('2026-07-01T08:00:00+07:00');
  assert.equal(make({ license: exp }).view().mode, 'expired');
  fs.rmSync(path.dirname(path.dirname(trialFile)), { recursive: true, force: true });
});

test('giáo viên vẫn làm được mọi việc như trước: dạy trọn một buổi có trò chơi, xuất kết quả, tiến độ', async () => {
  await T({ type: 'start', id: 'khoidong01' });
  const l = (await raw('GET', '/api/lesson?id=khoidong01')).data;
  const toks = [(await join('10.10.0.1', 'Học Sinh Một')).data.token, (await join('10.10.0.2', 'Học Sinh Hai')).data.token];
  for (let i = 0; i < l.slides.length; i++) {
    assert.equal((await T({ type: 'goto', v: i })).status, 200);
    const s = l.slides[i];
    if (s.type === 'wheel') assert.equal((await T({ type: 'spin' })).status, 200);
    if (['race', 'react', 'reveal'].includes(s.type)) assert.equal((await T({ type: 'game', op: s.type === 'race' ? 'start' : s.type === 'react' ? 'round' : 'ask', k: 0 })).status, 200, s.type);
    if (['quiz', 'tf', 'poll'].includes(s.type)) for (const tk of toks) assert.equal((await HS('10.10.0.9', { type: 'answer', token: tk, slide: s.id, v: 0, cms: 1500 })).status, 200);
    const gv = await raw('GET', `/img?l=khoidong01&s=${s.id}&v=1`);
    assert.ok([200, 404].includes(gv.status));
  }
  assert.equal((await T({ type: 'export' })).status, 200);
  const end = await T({ type: 'end' });
  assert.match(end.data.file, /KetQua/);
  assert.equal((await raw('GET', '/api/progress')).status, 200);
  assert.equal((await raw('GET', '/tien-do')).status, 200);
  assert.equal((await raw('GET', '/api/progress.csv')).status, 200);
});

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
process.env.LOPHOC_TRIAL_FILE = path.join(dir, 'appdata', 'trial.json');   // không đụng vào %APPDATA% của máy thật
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

test('library lists the sample lessons and pages are served', async () => {
  const lib = await call('GET', '/api/lessons');
  assert.equal(lib.status, 200);
  assert.deepEqual(lib.data.lessons.map(l => l.id).sort(), ['hd8tn10c3', 'hdtn10cd4', 'hdtn11cd4', 'hdtn11cd4b', 'hdtn12cd4', 'hdtnai01', 'khoidong01', 'kns01', 'kns02', 'kns03', 'kns04', 'kns05', 'mau24h01', 'thpt01', 'thpt02', 'thpt03', 'thpt04', 'thpt05', 'thpt06']);
  const hd8 = await call('GET', '/api/lesson?id=hd8tn10c3');
  for (const s of hd8.data.slides.filter(s => s.type === 'tf')) assert.deepEqual(s.opts, ['Đúng', 'Sai']);   // phones need both buttons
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

  // points do not jump before the reveal (that would tell students who was right); the teacher sees them
  assert.equal(app._test.studentState(join.data.token).me.pts, 0);
  const gv = app._test.teacherState();
  assert.ok(gv.rank.find(r => r.name === 'Nguyễn Văn An').pts > 500);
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

test('class Wi-Fi from the laptop: on, off and readable errors', async () => {
  const { createHotspot, script, explain } = require('../hotspot');
  const ps = script('on', 'LopHoc-1234', '12345678');
  assert.match(ps, /\$c\.Ssid='LopHoc-1234';\$c\.Passphrase='12345678'/);
  assert.match(ps, /IAsyncOperation`1/);                                  // PowerShell generic name kept intact
  const settings = { hsSsid: 'bad name;', hsPass: '1' };
  const runs = [];
  let reply = 'OK';
  const hs = createHotspot(settings, () => {}, () => {}, async cmd => { runs.push(cmd); return reply; });
  assert.match(settings.hsSsid, /^LopHoc-\d{4}$/);                         // unsafe values replaced
  assert.ok(settings.hsPass.length >= 8);
  assert.equal((await hs.set(true)).on, true);
  assert.match(runs[0], /'on' -eq 'off'/);
  reply = 'ERR:NOPROFILE';
  const failed = await hs.set(true);
  assert.equal(failed.on, false);
  assert.match(failed.msg, /chưa có kết nối mạng/);
  reply = 'OFF';
  const off = await hs.set(false);
  assert.equal(off.off, true);
  assert.equal(settings.hotspot, 'off');
  assert.equal(explain('OK'), null);
});

test('lophoc.vn DNS answers with the laptop and phones are sent to the class page', async () => {
  const { answer, shouldRedirect } = require('../captive');
  const query = Buffer.from([0x12, 0x34, 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0, 6, ...Buffer.from('lophoc'), 2, ...Buffer.from('vn'), 0, 0, 1, 0, 1]);
  const r = answer(query, '192.168.137.1');
  assert.equal(r.name, 'lophoc.vn');
  assert.equal(r.packet.readUInt16BE(0), 0x1234);                         // same id
  assert.equal(r.packet.readUInt16BE(6), 1);                              // one answer
  assert.deepEqual([...r.packet.slice(-4)], [192, 168, 137, 1]);
  const aaaa = Buffer.from(query); aaaa.writeUInt16BE(28, aaaa.length - 4);
  assert.equal(answer(aaaa, '192.168.137.1').packet.readUInt16BE(6), 0); // no IPv6 answer
  const known = new Set(['192.168.1.5']);
  assert.equal(shouldRedirect('connectivitycheck.gstatic.com', '/generate_204', known), true);
  assert.equal(shouldRedirect('captive.apple.com', '/hotspot-detect.html', known), true);
  assert.equal(shouldRedirect('lophoc.vn', '/', known), false);
  assert.equal(shouldRedirect('192.168.137.1', '/', known), false);
  assert.equal(shouldRedirect('anything.com', '/api/s', known), false);

  app.hotspot.state.on = true;
  app._test.passed.clear();
  try {
    const r2 = await new Promise((resolve, reject) => {
      require('http').get(base + '/generate_204', { headers: { Host: 'connectivitycheck.gstatic.com' } }, res => { res.resume(); resolve(res); }).on('error', reject);
    });
    assert.equal(r2.statusCode, 302);
    assert.match(r2.headers.location, /192\.168\.137\.1|lophoc\.vn/);
    assert.match(app._test.teacherState().wifi.ssid, /^LopHoc-/);          // students are told to join the laptop's Wi-Fi
    // once this phone has joined the class, its probes are answered "online" so the portal window is not closed and reopened
    app._test.passed.set('127.0.0.1', Date.now());                     // what a join or /events with a valid token records
    const probe = (host, path) => new Promise((resolve, reject) => require('http').get(base + path, { headers: { Host: host } }, res => {
      let b = ''; res.on('data', c => b += c); res.on('end', () => resolve({ status: res.statusCode, b }));
    }).on('error', reject));
    assert.equal((await probe('connectivitycheck.gstatic.com', '/generate_204')).status, 204);
    assert.match((await probe('captive.apple.com', '/hotspot-detect.html')).b, /Success/);
    assert.equal((await probe('www.msftconnecttest.com', '/connecttest.txt')).b, 'Microsoft Connect Test');
    assert.equal((await probe('anything.com', '/')).status, 302);                     // other unknown sites still go to the class page
    app._test.passed.clear();
  } finally { app.hotspot.state.on = false; }
  assert.equal((await fetch(base + '/generate_204', { redirect: 'manual' })).status, 404);   // not redirected when the hotspot is off
});

test('pages are gzipped and revalidated with 304', async () => {
  const r = await new Promise((resolve, reject) => require('http').get(base + '/', { headers: { 'Accept-Encoding': 'gzip' } }, res => {
    const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => resolve({ res, buf: Buffer.concat(chunks) }));
  }).on('error', reject));
  assert.equal(r.res.headers['content-encoding'], 'gzip');
  const html = require('zlib').gunzipSync(r.buf).toString('utf8');
  assert.match(html, /Lớp học chung/);
  assert.ok(r.buf.length < Buffer.byteLength(html) / 2);
  assert.equal((await fetch(base + '/', { headers: { 'If-None-Match': r.res.headers.etag } })).status, 304);
});

test('live updates: each phone only receives a packet when its own screen changes', async () => {
  await call('POST', '/api/t', { type: 'start', id: 'mau24h01' });
  const lesson = (await call('GET', '/api/lesson?id=mau24h01')).data;
  const qi = lesson.slides.findIndex(s => s.type === 'quiz');
  const a = (await call('POST', '/api/s', { type: 'join', name: 'Lê Văn Cường', cid: 'x1' })).data.token;
  const b = (await call('POST', '/api/s', { type: 'join', name: 'Phạm Thị Dung', cid: 'x2' })).data.token;
  await call('POST', '/api/t', { type: 'goto', v: qi });
  const open = token => {
    const ctl = new AbortController(), got = [];
    const done = fetch(`${base}/events?token=${token}`, { signal: ctl.signal }).then(async r => {
      const dec = new TextDecoder();
      for await (const chunk of r.body) for (const m of dec.decode(chunk).matchAll(/^data: (\{.*\})$/gm)) got.push(JSON.parse(m[1]));
    }).catch(() => {});
    return { got, close: () => { ctl.abort(); return done; } };
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const A = open(a), B = open(b);
  await wait(400);
  assert.equal(A.got.length, 1);                                  // the state, once
  assert.equal(A.got[0].slide.type, 'quiz');
  const before = B.got.length;
  await call('POST', '/api/s', { type: 'answer', token: a, slide: lesson.slides[qi].id, v: 0 });
  await wait(400);
  assert.equal(B.got.length, before);                             // someone else answering changes nothing on B's phone
  assert.ok(A.got.at(-1).slide.mine);                             // A's own screen shows the answer was sent
  await call('POST', '/api/t', { type: 'reveal', v: true });
  await wait(200);
  assert.ok(B.got.at(-1).slide.reveal);
  await Promise.all([A.close(), B.close()]);
  await call('POST', '/api/t', { type: 'end' });
});

test('class Wi-Fi: live phone count from Windows and choice of band', async () => {
  const { createHotspot, script, parseWatch, bandNote, explain } = require('../hotspot');
  assert.match(script('on', 'LopHoc-1', '12345678', '5'), /\$b=2;/);
  assert.match(script('on', 'LopHoc-1', '12345678', '2.4'), /\$b=1;/);
  assert.match(script('on', 'LopHoc-1', '12345678', 'xx'), /\$b=0;/);              // unknown → auto
  assert.match(script('watch', 'a', '12345678'), new RegExp(`-Id ${process.pid} `)); // watcher exits with the app
  assert.deepEqual(parseWatch('C:12:128:1'), { clients: 12, max: 128, on: true });
  assert.equal(parseWatch('C:ERR'), null);
  assert.equal(explain('OK:FALLBACK'), null);                                       // on, just not on 5 GHz
  assert.match(bandNote('OK:FALLBACK'), /5 GHz/);
  assert.equal(bandNote('OK'), '');

  const settings = {}, runs = [];
  let feed = null, stopped = 0;
  const hs = createHotspot(settings, () => {}, () => {}, async cmd => { runs.push(cmd); return 'OK'; }, async () => 8,
    (ps, onLine) => { feed = onLine; return { stop: () => { stopped++; } }; });
  await hs.set(true);
  feed('C:3:128:1');
  assert.equal(hs.view().clients, 3);
  assert.equal(hs.view().maxPeers, 128);                                             // Windows' own figure wins
  await hs.setBand('5');
  assert.equal(settings.hsBand, '5');
  assert.match(runs.at(-1), /\$b=2;/);                                               // re-broadcast on the new band
  await hs.set(false);
  assert.equal(stopped, 1);
  assert.equal(hs.view().clients, null);
});

test('class Wi-Fi device limit is read from the registry and raised safely', () => {
  const { parsePeers, peersCommand } = require('../hotspot');
  assert.equal(parsePeers(''), 8);                                // key missing: Windows default
  assert.equal(parsePeers('\r\n    WifiMaxPeers    REG_DWORD    0x32\r\n'), 50);
  assert.equal(parsePeers('WifiMaxPeers    REG_DWORD    0x400'), 128);
  assert.match(peersCommand(50), /WifiMaxPeers \/t REG_DWORD \/d 50 \/f/);
  assert.match(peersCommand(9999), /\/d 128 /);
  assert.equal(require('../hotspot').WANT_PEERS, 128);                  // ask Windows for its maximum
});

test('languages: dictionary is served, patterns are strict, self-study works offline in English', async () => {
  for (const p of ['/i18n.js', '/i18n-en.js']) assert.equal((await call('GET', p)).status, 200, p);
  for (const p of ['/', '/gv', '/tien-do']) assert.match((await call('GET', p)).text, /<script src="\/i18n\.js"><\/script><script src="\/i18n-en\.js"><\/script>/, p);
  const { shouldRedirect } = require('../captive');
  assert.equal(shouldRedirect('anything.com', '/i18n-en.js', new Set()), false);   // loads behind the class Wi-Fi portal too

  // the translation engine, outside a browser
  const vm = require('vm');
  const sandbox = { localStorage: { getItem: () => 'en', setItem() {} }, location: {}, MutationObserver: class { observe() {} },
    document: { readyState: 'loading', documentElement: {}, getElementsByClassName: () => [], getElementById: () => 1, addEventListener() {} } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of ['i18n.js', 'i18n-en.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8'), sandbox);
  const t = sandbox.LH_I18N.t;
  assert.equal(t('Vào lớp'), 'Join class');
  assert.equal(t('Lớp đang có 12 bạn.'), 'Students in class: 12.');
  assert.equal(t('  Trang 3/10 '), '  Page 3/10 ');                                       // no accents, spaces kept
  assert.equal(t('Chưa đúng. Đáp án: Lên lịch'), 'Not quite. Answer: Lên lịch');          // lesson content stays as written
  assert.equal(t('Từ khoá: Coi trọng thời gian'), 'Từ khoá: Coi trọng thời gian');        // {n} only matches numbers
  assert.equal(t('Slide chưa hoàn chỉnh: cần ít nhất 2 ý, đáp án đúng đang trống.'), 'Slide not complete: needs at least 2 items, the correct answer is empty.');
  assert.equal(t('Một câu chưa có trong bảng'), 'Một câu chưa có trong bảng');             // unknown: unchanged

  const page = (await call('GET', '/api/selfstudy?id=mau24h01')).text;
  assert.ok(page.includes('LH_I18N.add(\'en\''), 'dictionary is inside the offline file');
  assert.ok(!page.includes('/*__I18N__*/'));
  assert.ok(!/src="https?:|src="\//.test(page), 'no external scripts');
});

test('a lesson exports as an offline HTML slideshow', async () => {
  for (const id of ['thpt04', 'hdtnai01', 'hdtn11cd4b']) {
    const r = await call('GET', `/api/presentation?id=${id}`);
    assert.equal(r.status, 200, id);
    assert.match(r.headers.get('content-disposition'), /attachment; filename="trinh-chieu-/);
    assert.ok(!r.text.includes('/*__BAI__*/') && !r.text.includes('/*__TITLE__*/'), id + ' filled in');
    assert.ok(!/src="https?:|href="https?:/.test(r.text), id + ' no external resources');
    const js = r.text.split('<script>')[1].split('</script>')[0];
    assert.doesNotThrow(() => new Function(js), id + ' script parses');
    const data = JSON.parse(js.split('\n').find(l => l.startsWith('const L=')).slice(8, -1));
    assert.equal(data.slides.length, (await call('GET', `/api/lesson?id=${id}`)).data.slides.length);
  }
  assert.equal((await call('GET', '/api/presentation?id=khong-co')).status, 404);
});

test('the offline tools open inside the app', async () => {
  for (const name of ['quiz-lop-hoc', 'lam-chu-24h-slide', 'quan-ly-24h-hoc-vien', 'dong-ho-lop-zoom', 'phieu-hd8', 'hdtn10-chu-de-4', 'hdtn11-chu-de-4', 'hdtn12-chu-de-4', 'hdtn-ai-trung-thuc']) {
    const r = await call('GET', `/cong-cu/${name}.html`);
    assert.equal(r.status, 200, name);
    assert.match(r.text, /<title>/);
  }
  assert.equal((await call('GET', '/cong-cu/../server.js')).status, 404);
});

test('new sample lessons reach an existing library once, and stay deleted', () => {
  const lib = fs.mkdtempSync(path.join(require('os').tmpdir(), 'lh-mau-'));
  const assets = require('../assets');
  fs.writeFileSync(path.join(lib, 'bai-cua-co.lophoc'), JSON.stringify({ id: 'x', title: 'Bài của cô', slides: [] }));
  assets.installSample(lib);                                   // kho cũ: không cài lại 2 bài mẫu cũ
  const names = () => fs.readdirSync(lib).filter(n => n.endsWith('.lophoc')).sort();
  assert.deepEqual(names(), ['bai-cua-co.lophoc', 'hdtn-thpt-dung-ai-thong-minh-trong-hoc-tap.lophoc', 'hdtn10-chu-de-4-chu-dong-tu-tin.lophoc', 'hdtn11-chu-de-4-ca-nha-cung-giai.lophoc', 'hdtn11-chu-de-4-dau-truong-gia-dinh.lophoc', 'hdtn12-chu-de-4-trach-nhiem-voi-gia-dinh.lophoc', 'khoi-dong-vui-5-tro-choi.lophoc',
    'kns-1-khoi-dong-tong-hop.lophoc', 'kns-2-an-toan-quanh-em.lophoc', 'kns-3-an-toan-tren-mang.lophoc', 'kns-4-giao-tiep-hop-tac.lophoc', 'kns-5-cam-xuc-cang-thang.lophoc',
    'thpt-1-lua-dao-truc-tuyen-deepfake.lophoc', 'thpt-2-thuoc-la-dien-tu-chat-gay-nghien.lophoc', 'thpt-3-ap-luc-suc-khoe-tinh-than.lophoc',
    'thpt-4-dung-ai-trung-thuc.lophoc', 'thpt-5-quan-li-tien-vay-online-ca-do.lophoc', 'thpt-6-ung-pho-thien-tai-bien-doi-khi-hau.lophoc']);
  fs.unlinkSync(path.join(lib, 'hdtn11-chu-de-4-ca-nha-cung-giai.lophoc'));
  assets.installSample(lib);
  assert.ok(!names().includes('hdtn11-chu-de-4-ca-nha-cung-giai.lophoc'), 'a deleted sample does not come back');
  fs.rmSync(lib, { recursive: true, force: true });
});

test('the Chủ đề 4 and life-skills lessons are well formed', async () => {
  for (const id of ['hdtn10cd4', 'hdtn11cd4', 'hdtn11cd4b', 'hdtn12cd4', 'hdtnai01', 'kns01', 'kns02', 'kns03', 'kns04', 'kns05', 'thpt01', 'thpt02', 'thpt03', 'thpt04', 'thpt05', 'thpt06']) {
    const l = (await call('GET', `/api/lesson?id=${id}`)).data;
    assert.equal(new Set(l.slides.map(s => s.id)).size, l.slides.length, id + ' slide ids unique');
    for (const s of l.slides) {
      if (s.type === 'quiz' || s.type === 'tf') assert.ok(s.ans >= 0 && s.ans < s.opts.length, `${id}/${s.id} answer in range`);
      if (s.type === 'match') assert.ok(s.pairs.length >= 2 && s.pairs.every(p => p.length === 2), `${id}/${s.id}`);
      if (s.type === 'order') assert.ok(s.items.length >= 2, `${id}/${s.id}`);
      assert.ok(s.title, `${id}/${s.id} has a title`);
      if (s.type === 'race') assert.ok(s.opts.length >= 2 && s.opts.length <= 4 && s.opts.every(o => o.length <= 24) && [20, 40, 60, 100, 150].includes(s.goal), `${id}/${s.id} race teams`);
      if (s.type === 'react') assert.ok([3, 5, 7, 10].includes(s.goal), `${id}/${s.id} react rounds`);
      if (s.type === 'reveal') assert.ok(s.word && s.pairs.length >= 2 && s.pairs.length <= 12, `${id}/${s.id} reveal tiles`);
      if (s.type === 'wheel' && s.mode === 'items') assert.ok(s.items.length >= 2, `${id}/${s.id} wheel items`);
    }
  }
});

test('blank templates stay out of the library, import as new lessons and are well formed', async () => {
  const folder = path.join(__dirname, '..', 'mau-trong');
  const files = fs.readdirSync(folder).filter(n => n.endsWith('.lophoc'));
  assert.ok(files.length >= 6);
  const before = (await call('GET', '/api/lessons')).data.lessons.map(l => l.id);
  for (const f of files) {
    const l = JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8'));
    assert.ok(!before.includes(l.id), f + ' is not installed by itself');
    assert.equal(new Set(l.slides.map(s => s.id)).size, l.slides.length, f + ' slide ids unique');
    for (const s of l.slides) {
      if (s.type === 'quiz' || s.type === 'tf') assert.ok(s.ans >= 0 && s.ans < s.opts.length, `${f}/${s.id} answer in range`);
      if (s.type === 'race') assert.ok(s.opts.length >= 2 && s.opts.length <= 4 && s.opts.every(o => o.length <= 24), `${f}/${s.id} race teams`);
      if (s.type === 'reveal') assert.ok(s.word && s.pairs.length >= 2 && s.pairs.length <= 12, `${f}/${s.id} reveal tiles`);
    }
    const a = (await call('POST', '/api/lesson', { action: 'import', lesson: l })).data.id;
    const b = (await call('POST', '/api/lesson', { action: 'import', lesson: l })).data.id;
    assert.notEqual(a, b, f + ' imports twice as two lessons');
    for (const id of [a, b]) {
      assert.equal((await call('GET', `/api/lesson?id=${id}`)).data.slides.length, l.slides.length);
      await call('POST', '/api/lesson', { action: 'delete', id });
    }
  }
});

test('class games: lucky wheel, rocket race, quick reaction and secret tiles', async () => {
  const T = b => call('POST', '/api/t', b), G = (tok, slide, b) => call('POST', '/api/s', Object.assign({ type: 'game', token: tok, slide }, b));
  const ids = { w: 'g-wheel', n: 'g-names', r: 'g-race', x: 'g-react', v: 'g-reveal' };
  const lesson = { title: 'Khởi động thử', slides: [
    { id: ids.w, type: 'wheel', mode: 'items', items: ['Hát', '', 'Kể chuyện', 'Đố vui'], drop: true },
    { id: ids.n, type: 'wheel', mode: 'names' },
    { id: ids.r, type: 'race', title: 'Đua', opts: ['Đỏ', 'Xanh'], goal: 20 },
    { id: ids.x, type: 'react', title: 'Phản xạ', goal: 3 },
    { id: ids.v, type: 'reveal', title: 'Đoán chủ đề', word: 'Tự tin / tu tin', image: 'data:image/png;base64,iVBORw0KGgo=', pairs: [['Thủ đô Việt Nam?', 'Hà Nội'], ['Thảo luận nhóm', ''], ['', 'bỏ qua']] },
  ] };
  const id = (await call('POST', '/api/lesson', { action: 'save', lesson })).data.id;
  await T({ type: 'start', id });
  const tok = [];
  for (const n of ['An', 'Bình', 'Chi', 'Dũng']) tok.push((await call('POST', '/api/s', { type: 'join', name: 'Bạn ' + n, cid: 'g' + n })).data.token);
  const ses = app._test.state(), hs = i => app._test.studentState(tok[i]).slide;

  // vòng quay ô tự nhập: ô trống bị bỏ, ô đã trúng không lặp lại tới khi hết ô, kim dừng đúng lát trúng
  await T({ type: 'goto', v: 0 });
  const got = [];
  for (let i = 0; i < 4; i++) {
    assert.equal((await T({ type: 'spin' })).status, 200);
    const w = app._test.teacherState().slide.wheel, slice = 360 / w.labels.length;
    assert.deepEqual(w.labels, ['Hát', 'Kể chuyện', 'Đố vui']);
    assert.ok(w.to - w.from >= 360 * 7);
    assert.equal(Math.floor((((-w.to) % 360) + 360) % 360 / slice), w.idx, 'pointer lands on the picked slice');
    got.push(w.label);
  }
  assert.equal(new Set(got.slice(0, 3)).size, 3);
  assert.equal(hs(0).wheel.label, got[3]);                                // phones spin the same wheel

  // vòng quay gọi tên: đúng một bạn thấy "đến lượt bạn"
  await T({ type: 'goto', v: 1 });
  await T({ type: 'spin' });
  assert.equal(tok.filter((_, i) => hs(i).wheel.me).length, 1);

  // đua tên lửa: chia đội đều ngay khi mở slide, chạm trước hiệu lệnh không tính, chặn bấm tự động
  await T({ type: 'goto', v: 2 });
  assert.deepEqual(tok.map((_, i) => hs(i).team), [0, 1, 0, 1]);
  await T({ type: 'game', op: 'start' });
  await G(tok[0], ids.r, { op: 'tap', n: 5 });
  assert.equal(hs(0).taps, 0, 'taps during the 3-2-1 countdown do not count');
  ses.game[ids.r].startAt = Date.now() - 1000;                           // hiệu lệnh đã qua 1 giây
  await G(tok[0], ids.r, { op: 'tap', n: 500 });
  assert.ok(hs(0).taps >= 31 && hs(0).taps <= 34, 'at most 16 taps a second (+15 slack), not 500');   // vài chục ms trễ của máy cho thêm 1–2 lần
  await G(tok[1], ids.r, { op: 'tap', n: 10 });
  ses.game[ids.r].startAt = Date.now() - 10000;
  await G(tok[2], ids.r, { op: 'tap', n: 9 });                            // đội Đỏ: 40 chạm = 2 bạn × 20 → về đích
  const race = app._test.teacherState().slide;
  assert.equal(race.phase, 'done');
  assert.deepEqual(race.order, [0, 1]);
  assert.equal(hs(0).pts, 600); assert.equal(hs(1).pts, 400); assert.equal(hs(3).pts, undefined);   // Dũng không chạm: không có điểm
  await G(tok[3], ids.r, { op: 'tap', n: 5 });
  assert.equal(hs(3).taps, 0, 'no taps after the finish');

  // phản xạ nhanh: chạm sớm bị loại, nhanh nhất +500, điểm hiện ngay không chờ công bố
  await T({ type: 'goto', v: 3 });
  await T({ type: 'game', op: 'round' });
  assert.equal(hs(0).phase, 'wait');
  await G(tok[0], ids.x, { op: 'react', round: 1, ms: 250 });
  assert.equal(hs(0).mine, -1, 'a tap before the screen turned green is a false start');
  ses.game[ids.x].goAt = Date.now() - 500;
  await G(tok[1], ids.x, { op: 'react', round: 1, ms: 310 });
  await G(tok[2], ids.x, { op: 'react', round: 1, ms: 240 });
  await G(tok[3], ids.x, { op: 'react', round: 1, ms: 40 });              // nhanh hơn khả năng con người
  await G(tok[2], ids.x, { op: 'react', round: 1, ms: 100 });             // chỉ tính lần chạm đầu
  await T({ type: 'game', op: 'end' });
  assert.equal(hs(2).rank, 1); assert.equal(hs(2).pts, 500); assert.equal(hs(1).pts, 400);
  assert.equal(hs(3).mine, -1); assert.equal(hs(0).pts, undefined);
  assert.equal(app._test.studentState(tok[2]).me.pts, 600 + 500);           // đua + phản xạ, cộng ngay
  await T({ type: 'game', op: 'round' }); await T({ type: 'game', op: 'round' }); await T({ type: 'game', op: 'end' });
  await T({ type: 'game', op: 'round' }); await T({ type: 'game', op: 'end' });
  assert.equal((await T({ type: 'game', op: 'round' })).status, 409, 'only the configured number of rounds');

  // lật ô bí mật: đáp án không dấu vẫn đúng, ảnh bí mật không gửi xuống điện thoại trước khi công bố
  await T({ type: 'goto', v: 4 });
  assert.equal(hs(0).img, '');
  assert.equal(hs(0).n, 2, 'tiles without a question are dropped');
  assert.equal(hs(0).word, undefined);
  await T({ type: 'game', op: 'ask', k: 0 });
  assert.equal(hs(0).q, 'Thủ đô Việt Nam?');
  await G(tok[0], ids.v, { op: 'tile', k: 0, v: 'ha noi' });
  await G(tok[1], ids.v, { op: 'tile', k: 0, v: 'Huế' });
  await G(tok[1], ids.v, { op: 'tile', k: 0, v: 'Hà Nội' });              // một lần trả lời mỗi ô
  assert.equal(hs(0).mineOk, true); assert.equal(hs(1).mineOk, false);
  await T({ type: 'game', op: 'open' });
  assert.deepEqual(hs(1).answers, [{ k: 0, a: 'Hà Nội' }]);
  await G(tok[2], ids.v, { op: 'guess', v: 'TU TIN' });
  for (let i = 0; i < 4; i++) await G(tok[3], ids.v, { op: 'guess', v: 'sai ' + i });
  assert.equal(hs(2).rank, 1); assert.equal(hs(3).left, 0);
  await G(tok[3], ids.v, { op: 'guess', v: 'Tự tin' });
  assert.equal(hs(3).rank, 0, 'no guesses after three wrong ones');
  assert.equal(app._test.teacherState().slide.solvedN, 1);
  await T({ type: 'game', op: 'word' });
  assert.match(hs(3).img, /^\/img\?/);
  assert.equal(hs(3).word, 'Tự tin / tu tin');
  assert.equal(hs(2).pts, 1000); assert.equal(hs(0).pts, 200);

  // điểm trò chơi vào bảng xếp hạng và file kết quả; bài tự học bỏ các trò chơi chỉ chơi trên lớp
  assert.equal(app._test.teacherState().rank.find(r => r.name === 'Bạn Chi').pts, 1500 + 600);
  const self = (await call('GET', '/api/selfstudy?id=' + id)).text;
  assert.ok(!/"type":"(wheel|race|react|reveal)"/.test(self));
  const end = await T({ type: 'end' });
  const csv = fs.readFileSync(path.join(dir, end.data.file), 'utf8');
  assert.match(csv, /Trò chơi 1: Đua/);
  assert.match(csv, /"\+600"/);
});

test('security: PIN guessing is locked out, remote teacher screen is opt-in, Wi-Fi password is strong', async () => {
  const t = app._test, S = t.settings;
  const remote = (ip, cookie) => ({ socket: { remoteAddress: ip }, headers: { cookie: cookie || '' } });
  // cài đặt của bản cũ được nâng cấp một lần
  const old = t.migrateSettings({ pin: '1234', hotspot: '', hsPass: '50841105' });
  assert.equal(old.version, 2); assert.match(old.pin, /^\d{6}$/); assert.equal(old.hotspot, 'auto'); assert.equal(old.remoteTeacher, false);
  assert.deepEqual(t.migrateSettings({ pin: '654321', hotspot: 'off', remoteTeacher: true, version: 2 }), { pin: '654321', hotspot: 'off', remoteTeacher: true, version: 2 });
  assert.match(S.pin, /^\d{6}$/);
  for (const raw of [{ pin: '2468', hotspot: '' }, { pin: '2468', hotspot: '', version: 2 }, {}]) {   // file cũ, file lỡ ghi phiên bản, file trống
    const l = t.loadSettings(raw);
    assert.match(l.pin, /^\d{6}$/); assert.equal(l.hotspot, 'auto'); assert.equal(l.remoteTeacher, false); assert.equal(l.version, 2);
  }
  // mật khẩu Wi-Fi lớp: 10 ký tự không dễ nhầm; mật khẩu 8 chữ số cũ bị cảnh báo
  const { strongPass, weakPass } = require('../hotspot');
  const p = strongPass();
  assert.match(p, /^[a-hj-km-np-z2-9]{10}$/);
  assert.equal(weakPass('50841105'), true); assert.equal(weakPass(p), false);
  // máy khác: mặc định không mở được màn giáo viên, kể cả đúng PIN
  S.remoteTeacher = false;
  assert.equal(t.teacherAuth(remote('192.168.137.20'), S.pin).ok, false);
  assert.equal(t.teacherAuth(remote('127.0.0.1'), '').ok, true, 'the laptop itself needs no PIN');
  // bật mở từ máy khác: sai 5 lần thì bị khoá, đúng PIN lúc đang khoá cũng không vào được
  await call('POST', '/api/t', { type: 'remote', on: true });
  assert.equal(S.remoteTeacher, true);
  const wrong = S.pin === '111111' ? '222222' : '111111';
  for (let i = 0; i < 4; i++) assert.equal(t.teacherAuth(remote('192.168.137.21'), wrong).status, 403);
  assert.equal(t.teacherAuth(remote('192.168.137.21'), wrong).status, 429);
  const locked = t.teacherAuth(remote('192.168.137.21'), S.pin);
  assert.equal(locked.ok, false); assert.match(locked.msg, /Thử lại sau \d+ giây/);
  // máy khác (IP khác) không bị ảnh hưởng; đúng PIN thì nhận cookie, lần sau không cần PIN
  const good = t.teacherAuth(remote('192.168.137.22'), S.pin);
  assert.equal(good.ok, true); assert.equal(good.fresh, true);
  let cookie = ''; t.issueCookie({ setHeader: (k, v) => { cookie = v; } });
  assert.match(cookie, /^lhgv=[a-f0-9]{32}; HttpOnly; SameSite=Strict; Path=\/$/);
  const jar = cookie.split(';')[0];
  assert.equal(t.teacherAuth(remote('192.168.137.22', jar), '').ok, true);
  assert.equal(t.teacherAuth(remote('192.168.137.22', 'lhgv=' + 'a'.repeat(32)), '').ok, false, 'made-up cookies do not work');
  // đổi PIN: cookie cũ hết hiệu lực
  const before = S.pin;
  await call('POST', '/api/t', { type: 'newPin' });
  assert.notEqual(S.pin, before); assert.match(S.pin, /^\d{6}$/);
  assert.equal(t.teacherAuth(remote('192.168.137.22', jar), '').ok, false);
  await call('POST', '/api/t', { type: 'remote', on: false });
  assert.equal((await call('POST', '/api/check', { pin: '' })).data.ok, true);
  // PIN không còn hiện trong địa chỉ trang của màn giáo viên
  const gv = (await call('GET', '/gv')).text;
  assert.ok(!/'pin='\+encodeURIComponent/.test(gv));
});

test('a class left open for more than 8 hours closes itself and keeps the results', async () => {
  await call('POST', '/api/t', { type: 'start', id: 'mau24h01' });
  await call('POST', '/api/s', { type: 'join', name: 'Bạn Quên Về', cid: 'q1' });
  await call('POST', '/api/t', { type: 'goto', v: 0 });                     // ghi phiên dạy xuống đĩa
  const file = path.join(dir, 'phien-day-hien-tai.json'), saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.version, 1); assert.ok(saved.last > 0);
  // mở lại ngay (lỡ tắt chương trình giữa giờ): vẫn dạy tiếp
  app._test.resumeSession();
  assert.ok(app._test.state());
  // để qua đêm: tự kết thúc, lưu kết quả, báo cho thầy cô
  const old = Date.now() - 9 * 3600 * 1000;
  fs.writeFileSync(file, JSON.stringify(Object.assign(saved, { last: old, shown: old, started: old })));
  const before = fs.readdirSync(path.join(dir, 'KetQua')).length;
  app._test.resumeSession();
  assert.equal(app._test.state(), null);
  assert.ok(!fs.existsSync(file));
  assert.equal(fs.readdirSync(path.join(dir, 'KetQua')).filter(f => f.endsWith('.csv')).length > 0, true);
  assert.ok(fs.readdirSync(path.join(dir, 'KetQua')).length >= before);
  assert.match(app._test.notice(), /tự kết thúc.*Kết quả đã lưu/);
  assert.match(app._test.teacherState().notice, /tự kết thúc/);
  await call('POST', '/api/t', { type: 'dismiss' });
  assert.equal(app._test.notice(), '');
});

test('a student who drops out rejoins from any phone or browser and keeps every answer', async () => {
  const lesson = { title: 'Vào lại', slides: [
    { id: 'rj-q1', type: 'quiz', title: 'Câu 1', opts: ['A', 'B'], ans: 0, time: 30 },
    { id: 'rj-q2', type: 'tf', title: 'Câu 2', opts: ['Đúng', 'Sai'], ans: 1, time: 30 }] };
  const id = (await call('POST', '/api/lesson', { action: 'save', lesson })).data.id;
  await call('POST', '/api/t', { type: 'start', id });
  const join = b => call('POST', '/api/s', Object.assign({ type: 'join' }, b));
  const count = () => Object.keys(app._test.state().students).length;

  app._test.passed.clear();
  const a = (await join({ name: 'Nguyễn Văn An', cid: 'phone-A' })).data.token;
  assert.ok(app._test.passed.has('127.0.0.1'), 'a joined phone is let through the Wi-Fi portal');
  // the same phone lost its saved token (screen off closed Zalo / the Wi-Fi sign-in window): offered a one-tap rejoin once it is offline
  const hint = async () => (await call('POST', '/api/s', { type: 'hint' })).data.hint;
  const me = app._test.state().tokens[a];
  assert.deepEqual(await hint(), { id: me, name: 'Nguyễn Văn An' });
  assert.equal((await join({ name: 'Nguyễn Văn An', same: me })).status, 200);
  await call('POST', '/api/t', { type: 'goto', v: 0 });
  assert.equal((await call('POST', '/api/s', { type: 'answer', token: a, op: 'r1', slide: 'rj-q1', v: 0, cms: 1500 })).status, 200);
  await call('POST', '/api/t', { type: 'reveal', v: true });
  const pts = app._test.studentState(a).me.pts;
  assert.ok(pts > 0);

  // cùng máy, mất token (xoá dữ liệu trình duyệt không xoá cid), gõ tên khác hoa thường, dấu, khoảng trắng
  const a2 = (await join({ name: '  nguyen van  AN ', cid: 'phone-A' })).data.token;
  assert.ok(a2, 'same phone rejoins without a question');
  assert.equal(count(), 1);
  assert.equal(app._test.studentState(a2).me.pts, pts);

  // máy khác (mượn máy bạn, mở bằng Chrome thay vì Zalo): được hỏi trước, xác nhận thì giữ nguyên điểm và đáp án
  const ask = (await join({ name: 'Nguyen Van An', cid: 'phone-B' })).data;
  assert.equal(ask.token, undefined);
  assert.equal(ask.ask.name, 'Nguyễn Văn An'); assert.equal(ask.ask.answered, 1);
  const b = (await join({ name: 'Nguyen Van An', cid: 'phone-B', same: ask.ask.id })).data.token;
  assert.equal(count(), 1, 'no duplicate student');
  const sb = app._test.studentState(b);
  assert.equal(sb.me.pts, pts); assert.equal(sb.slide.mine.v, 0); assert.equal(sb.slide.mine.ok, true);
  await call('POST', '/api/t', { type: 'goto', v: 1 });
  assert.equal((await call('POST', '/api/s', { type: 'answer', token: b, op: 'r2', slide: 'rj-q2', v: 1, cms: 1500 })).status, 200);
  assert.equal(Object.keys(app._test.state().resp['rj-q1']).length, 1);
  assert.ok(app._test.state().resp['rj-q2'][ask.ask.id], 'answers from the new phone go to the same student');
  // lần sau trên máy B không phải hỏi nữa
  assert.ok((await join({ name: 'Nguyễn Văn An', cid: 'phone-B' })).data.token);

  // bạn khác trùng tên: chọn "mình là bạn khác" thì thành học sinh mới, không lấy điểm của bạn kia
  const twin = await join({ name: 'Nguyễn Văn An', cid: 'phone-C' });
  assert.ok(twin.data.ask);
  const c = (await join({ name: 'Nguyễn Văn An', cid: 'phone-C', fresh: true })).data.token;
  assert.equal(count(), 2);
  assert.equal(app._test.studentState(c).me.pts, 0);
  // không thể nhận nhầm vào một bạn khác tên
  const lan = (await join({ name: 'Trần Thị Lan', cid: 'phone-D', same: ask.ask.id })).data;
  assert.ok(lan.token); assert.equal(count(), 3); assert.equal(app._test.studentState(lan.token).me.pts, 0);
  await call('POST', '/api/t', { type: 'end' });
});

test('licence: signed keys work offline, forged or expired keys do not, trial lasts 30 days', () => {
  const { createLicense, sign, verify } = require('../license');
  const { publicKey, privateKey } = require('crypto').generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'pem' });
  const DAY = 86400000, t0 = Date.parse('2026-01-01T08:00:00+07:00');
  let t = t0, saved = 0;
  const settings = {};
  const lic = createLicense(settings, () => saved++, { publicKey: pub, now: () => t });
  assert.equal(settings.trialStart, t0); assert.equal(saved, 1);
  assert.deepEqual(lic.view(), { mode: 'trial', daysLeft: 30 });
  t = t0 + 29.5 * DAY; assert.equal(lic.view().daysLeft, 1); assert.ok(lic.canTeach());
  t = t0 + 30 * DAY; assert.equal(lic.view().mode, 'ended'); assert.ok(!lic.canTeach()); assert.match(lic.blockedMsg(), /hết 30 ngày dùng thử/);

  const key = sign({ id: 'a1', to: 'Cô Lan', org: 'THPT Thử', exp: '2026-06-30' }, privateKey);
  assert.equal(verify(key.slice(0, -2) + (key.endsWith('A') ? 'BB' : 'AA'), pub).ok, false, 'tampered signature');
  const body = Buffer.from(JSON.stringify({ id: 'a1', to: 'Kẻ gian', org: '', exp: '' })).toString('base64url');
  assert.equal(verify('LHC1-' + body + '.' + key.split('.')[1], pub).ok, false, 'swapped payload');
  assert.equal(lic.activate('xin chao').ok, false);
  const other = require('crypto').generateKeyPairSync('ed25519').privateKey;
  assert.equal(lic.activate(sign({ id: 'x', to: 'Ai đó', exp: '' }, other)).ok, false, 'key from another seller');
  assert.equal(settings.license, undefined);

  const r = lic.activate('  ' + key.slice(0, 30) + '\n' + key.slice(30) + ' ');      // dán có xuống dòng, khoảng trắng
  assert.ok(r.ok); assert.equal(settings.license, key);
  assert.deepEqual(lic.view(), { mode: 'licensed', to: 'Cô Lan', org: 'THPT Thử', exp: '2026-06-30', id: 'a1' });
  assert.ok(lic.canTeach());
  t = Date.parse('2026-07-01T08:00:00+07:00');
  assert.equal(lic.view().mode, 'expired'); assert.ok(!lic.canTeach()); assert.match(lic.blockedMsg(), /hết hạn ngày 30\/06\/2026/);
  assert.equal(lic.activate(key).ok, false, 'expired key cannot be activated again');
  assert.ok(lic.activate(sign({ id: 'a2', to: 'Cô Lan', exp: '' }, privateKey)).ok);
  assert.equal(lic.view().mode, 'licensed'); assert.equal(lic.view().exp, '');
});

test('licence: teaching is blocked after the trial, the library and activation still work', async () => {
  const s = app._test.settings;
  const keep = { trialStart: s.trialStart, license: s.license };
  assert.equal(app._test.teacherState().license.mode, 'trial');
  s.trialStart = Date.now() - 31 * 86400000;
  const r = await call('POST', '/api/t', { type: 'start', id: 'kns01' });
  assert.equal(r.status, 403); assert.match(r.text, /dùng thử/);
  assert.equal((await call('GET', '/api/lessons')).status, 200);
  assert.equal(app._test.teacherState().license.mode, 'ended');
  const bad = await call('POST', '/api/t', { type: 'license', key: 'LHC1-abc.def' });
  assert.equal(bad.status, 400); assert.match(bad.text, /không hợp lệ/);
  Object.assign(s, keep); if (!keep.license) delete s.license;
  assert.equal((await call('POST', '/api/t', { type: 'start', id: 'kns01' })).status, 200);
  await call('POST', '/api/t', { type: 'end' });
});

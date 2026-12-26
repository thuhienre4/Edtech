/* Bản quyền: mã kích hoạt có chữ ký số Ed25519, kiểm tra hoàn toàn offline (lớp học không cần Internet).
 * Chưa có mã: dùng thử TRIAL_DAYS ngày đủ tính năng. Hết hạn dùng thử: vẫn mở bài, xem kết quả, chỉ không mở lớp mới.
 * Mã do người bán tạo bằng tools/tao-ma-kich-hoat.js (khoá bí mật giữ riêng, không nằm trong mã nguồn). */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Khoá công khai: chỉ dùng để KIỂM TRA mã. Thay bằng lệnh: node tools/tao-ma-kich-hoat.js khoi-tao
// BEGIN-PUBLIC-KEY
const PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAOv67BwT3qmhidYTaQjrdgwxnZBLFw1T/qKMIyQ3prS0=\n-----END PUBLIC KEY-----\n";
// END-PUBLIC-KEY

const TRIAL_DAYS = 30;
const DAY = 86400000;
const PREFIX = 'LHC1-';
const enc = b => Buffer.from(b).toString('base64url');
const dec = s => Buffer.from(s, 'base64url');
const endOfDay = d => Date.parse(d + 'T23:59:59+07:00');
const fmt = d => d.split('-').reverse().join('/');

/* data: { id, to (người được cấp), org (đơn vị), exp ('YYYY-MM-DD' hoặc '' = vĩnh viễn), iat } */
function sign(data, privateKey) {
  const body = enc(JSON.stringify(data));
  return PREFIX + body + '.' + enc(crypto.sign(null, Buffer.from(body), privateKey));
}

function verify(key, publicKey = PUBLIC_KEY, at = Date.now()) {
  const k = String(key || '').replace(/\s+/g, '');
  const m = /^LHC1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(k);
  if (!m) return { ok: false, msg: 'Mã kích hoạt không đúng định dạng (bắt đầu bằng LHC1-).' };
  let good = false;
  try { good = !!publicKey && crypto.verify(null, Buffer.from(m[1]), publicKey, dec(m[2])); } catch (e) { good = false; }
  if (!good) return { ok: false, msg: 'Mã kích hoạt không hợp lệ. Kiểm tra lại đã chép đủ cả mã chưa.' };
  let d;
  try { d = JSON.parse(dec(m[1]).toString('utf8')); } catch (e) { return { ok: false, msg: 'Mã kích hoạt không hợp lệ.' }; }
  if (d.exp && at > endOfDay(d.exp)) return { ok: false, expired: true, data: d, msg: `Mã kích hoạt đã hết hạn ngày ${fmt(d.exp)}.` };
  return { ok: true, data: d, key: k };
}

/* Bản sao ngày bắt đầu dùng thử nằm ngoài thư mục chương trình (Windows: %APPDATA%\LopHocChung\trial.json),
 * nên xoá cai-dat.json hay chép chương trình sang thư mục mới không làm lại được 30 ngày.
 * Kiểm thử đặt LOPHOC_TRIAL_FILE để không đụng vào máy thật. */
const IS_EXE = (() => { try { return require('node:sea').isSea(); } catch (e) { return false; } })();
function defaultTrialFile() {
  if (process.env.LOPHOC_TRIAL_FILE && !IS_EXE) return process.env.LOPHOC_TRIAL_FILE;   // file .exe không nghe biến này
  if (process.platform !== 'win32') return '';
  const base = process.env.APPDATA || (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Roaming') : '');
  return base ? path.join(base, 'LopHocChung', 'trial.json') : '';
}
function fileStore(file) {
  if (!file) return null;
  return {
    read() { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } },
    write(data) { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); } catch (e) { /* không ghi được: vẫn chạy */ } },
  };
}
const num = x => (Number.isFinite(x) ? x : NaN);
const minOf = list => { const v = list.filter(Number.isFinite); return v.length ? Math.min(...v) : NaN; };
const maxOf = list => { const v = list.filter(Number.isFinite); return v.length ? Math.max(...v) : NaN; };
const BACK_LIMIT = 2 * DAY;      // đồng hồ lùi quá 2 ngày so với lần dùng gần nhất: coi như đang ở lần dùng gần nhất
const SEEN_STEP = 3600000;       // ghi lại "lần dùng gần nhất" mỗi giờ một lần, không ghi đĩa liên tục

/* opts: publicKey, now (đồng hồ, để kiểm thử), store ({ read, write }; chương trình truyền trialStore(), không truyền = không dùng bản sao) */
function createLicense(settings, save, opts = {}) {
  const pub = opts.publicKey || PUBLIC_KEY;
  const clock = opts.now || Date.now;
  const store = opts.store || null;
  const copy = (store && store.read()) || {};
  // Ngày bắt đầu dùng thử = ngày sớm nhất đọc được; lần dùng gần nhất = lần muộn nhất.
  const start = minOf([num(settings.trialStart), num(copy.trialStart)]);
  let seen = maxOf([num(settings.lastSeen), num(copy.lastSeen)]);
  if (!settings.license && typeof copy.license === 'string') settings.license = copy.license;   // cai-dat.json mất: vẫn giữ mã đã kích hoạt
  settings.trialStart = Number.isFinite(start) ? start : clock();
  /* Giờ dùng để tính hạn: đồng hồ máy, trừ khi bị chỉnh lùi quá 2 ngày so với lần dùng gần nhất. */
  const at = () => { const t = clock(); return Number.isFinite(seen) && t < seen - BACK_LIMIT ? seen : t; };
  function remember(force) {
    const t = clock();
    if (!force && Number.isFinite(seen) && t < seen + SEEN_STEP) return;
    if (!Number.isFinite(seen) || t > seen) seen = t;
    settings.lastSeen = seen; save();
    if (store) store.write({ trialStart: settings.trialStart, lastSeen: seen, license: settings.license || undefined });
  }
  remember(true);

  function view() {
    remember(false);
    const t = at();
    if (settings.license) {
      const r = verify(settings.license, pub, t);
      if (r.ok) return { mode: 'licensed', to: r.data.to || '', org: r.data.org || '', exp: r.data.exp || '', id: r.data.id || '' };
      if (r.expired) return { mode: 'expired', to: r.data.to || '', org: r.data.org || '', exp: r.data.exp, msg: r.msg };
    }
    const begin = Math.min(settings.trialStart, Number.isFinite(copy.trialStart) ? copy.trialStart : Infinity);
    const left = Math.min(TRIAL_DAYS, Math.max(0, Math.ceil((begin + TRIAL_DAYS * DAY - t) / DAY)));
    return { mode: left > 0 ? 'trial' : 'ended', daysLeft: left };
  }
  const canTeach = () => { const m = view().mode; return m === 'licensed' || m === 'trial'; };
  const blockedMsg = () => (view().mode === 'expired' ? view().msg : `Đã hết ${TRIAL_DAYS} ngày dùng thử.`) +
    ' Vẫn mở được bài giảng và xem kết quả; để tiếp tục dạy, nhập mã kích hoạt ở Thư viện bài giảng.';
  function activate(key) {
    const r = verify(key, pub, at());
    if (!r.ok) return { ok: false, msg: r.msg };
    settings.license = r.key; remember(true);
    return { ok: true, view: view() };
  }
  return { view, canTeach, blockedMsg, activate };
}

const trialStore = () => fileStore(defaultTrialFile());

module.exports = { createLicense, verify, sign, trialStore, fileStore, TRIAL_DAYS, PREFIX };

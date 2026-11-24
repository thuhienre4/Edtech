/* Bản quyền: mã kích hoạt có chữ ký số Ed25519, kiểm tra hoàn toàn offline (lớp học không cần Internet).
 * Chưa có mã: dùng thử TRIAL_DAYS ngày đủ tính năng. Hết hạn dùng thử: vẫn mở bài, xem kết quả, chỉ không mở lớp mới.
 * Mã do người bán tạo bằng tools/tao-ma-kich-hoat.js (khoá bí mật giữ riêng, không nằm trong mã nguồn). */
'use strict';
const crypto = require('crypto');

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

function createLicense(settings, save, opts = {}) {
  const pub = opts.publicKey || PUBLIC_KEY;
  const clock = opts.now || Date.now;
  if (!Number.isFinite(settings.trialStart)) { settings.trialStart = clock(); save(); }

  function view() {
    const t = clock();
    if (settings.license) {
      const r = verify(settings.license, pub, t);
      if (r.ok) return { mode: 'licensed', to: r.data.to || '', org: r.data.org || '', exp: r.data.exp || '', id: r.data.id || '' };
      if (r.expired) return { mode: 'expired', to: r.data.to || '', org: r.data.org || '', exp: r.data.exp, msg: r.msg };
    }
    const left = Math.min(TRIAL_DAYS, Math.max(0, Math.ceil((settings.trialStart + TRIAL_DAYS * DAY - t) / DAY)));
    return { mode: left > 0 ? 'trial' : 'ended', daysLeft: left };
  }
  const canTeach = () => { const m = view().mode; return m === 'licensed' || m === 'trial'; };
  const blockedMsg = () => (view().mode === 'expired' ? view().msg : `Đã hết ${TRIAL_DAYS} ngày dùng thử.`) +
    ' Vẫn mở được bài giảng và xem kết quả; để tiếp tục dạy, nhập mã kích hoạt ở Thư viện bài giảng.';
  function activate(key) {
    const r = verify(key, pub, clock());
    if (!r.ok) return { ok: false, msg: r.msg };
    settings.license = r.key; save();
    return { ok: true, view: view() };
  }
  return { view, canTeach, blockedMsg, activate };
}

module.exports = { createLicense, verify, sign, TRIAL_DAYS, PREFIX };

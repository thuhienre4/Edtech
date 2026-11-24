/* Công cụ của NGƯỜI BÁN: tạo khoá và cấp mã kích hoạt. Không đóng gói vào bản phát hành.
 *
 *   node tools/tao-ma-kich-hoat.js khoi-tao
 *       Tạo cặp khoá (một lần). Khoá bí mật lưu ở thư mục khoá (mặc định: <thư mục người dùng>/LopHocChung-ban-quyen),
 *       khoá công khai được ghi vào license.js. SAO LƯU khoá bí mật: mất nó là không cấp được mã cho bản đã bán.
 *
 *   node tools/tao-ma-kich-hoat.js cap --ten "Nguyễn Văn A" --don-vi "THPT Chu Văn An" [--het-han 2027-06-30]
 *       In ra mã kích hoạt và ghi vào so-ma-da-cap.csv trong thư mục khoá. Bỏ --het-han = vĩnh viễn.
 *
 *   node tools/tao-ma-kich-hoat.js kiem-tra <mã>
 *       Đọc thông tin của một mã.
 *
 * Đổi thư mục khoá: đặt biến môi trường LOPHOC_KEY_DIR.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { sign, verify } = require('../license');

const KEY_DIR = process.env.LOPHOC_KEY_DIR || path.join(os.homedir(), 'LopHocChung-ban-quyen');
const PRIV = path.join(KEY_DIR, 'khoa-bi-mat.pem');
const PUB = path.join(KEY_DIR, 'khoa-cong-khai.pem');
const LOG = path.join(KEY_DIR, 'so-ma-da-cap.csv');
const LICENSE_JS = path.join(__dirname, '..', 'license.js');

const [cmd, ...rest] = process.argv.slice(2);
const arg = name => { const i = rest.indexOf('--' + name); return i >= 0 ? rest[i + 1] : undefined; };
const die = m => { console.error(m); process.exit(1); };

function writePublicKey(pem) {
  const src = fs.readFileSync(LICENSE_JS, 'utf8');
  const out = src.replace(/\/\/ BEGIN-PUBLIC-KEY\r?\n[\s\S]*?\/\/ END-PUBLIC-KEY/, `// BEGIN-PUBLIC-KEY\nconst PUBLIC_KEY = ${JSON.stringify(pem)};\n// END-PUBLIC-KEY`);
  if (out === src && !src.includes(JSON.stringify(pem))) die('Không tìm thấy chỗ ghi khoá trong license.js.');
  fs.writeFileSync(LICENSE_JS, out);
}

if (cmd === 'khoi-tao') {
  if (fs.existsSync(PRIV)) {
    writePublicKey(fs.readFileSync(PUB, 'utf8'));
    console.log('Đã có khoá ở', KEY_DIR, '— dùng lại khoá này, ghi khoá công khai vào license.js.');
    process.exit(0);
  }
  fs.mkdirSync(KEY_DIR, { recursive: true });
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(PRIV, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  const pem = publicKey.export({ type: 'spki', format: 'pem' });
  fs.writeFileSync(PUB, pem);
  writePublicKey(pem);
  console.log('Đã tạo khoá ở', KEY_DIR);
  console.log('HÃY SAO LƯU file', PRIV, 'ra USB hoặc nơi an toàn. Không gửi file này cho ai, không đưa vào git.');
} else if (cmd === 'cap') {
  if (!fs.existsSync(PRIV)) die('Chưa có khoá. Chạy trước: node tools/tao-ma-kich-hoat.js khoi-tao');
  const to = (arg('ten') || '').trim(), org = (arg('don-vi') || '').trim(), exp = (arg('het-han') || '').trim();
  if (!to) die('Thiếu --ten "Tên người được cấp".');
  if (exp && !/^\d{4}-\d{2}-\d{2}$/.test(exp)) die('--het-han phải có dạng YYYY-MM-DD, ví dụ 2027-06-30.');
  const data = { id: crypto.randomBytes(4).toString('hex'), to, org, exp, iat: new Date().toISOString().slice(0, 10) };
  const key = sign(data, fs.readFileSync(PRIV, 'utf8'));
  if (!verify(key, fs.readFileSync(PUB, 'utf8')).ok) die('Lỗi: mã vừa tạo không tự kiểm tra được.');
  const q = s => `"${String(s).replace(/"/g, '""')}"`;
  if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, '﻿' + ['Mã số', 'Ngày cấp', 'Người được cấp', 'Đơn vị', 'Hết hạn', 'Mã kích hoạt'].map(q).join(',') + '\r\n');
  fs.appendFileSync(LOG, [data.id, data.iat, to, org, exp || 'vĩnh viễn', key].map(q).join(',') + '\r\n');
  console.log(`\nMã kích hoạt cho ${to}${org ? ' – ' + org : ''} (${exp ? 'hết hạn ' + exp : 'vĩnh viễn'}):\n\n${key}\n\nĐã ghi vào ${LOG}`);
} else if (cmd === 'kiem-tra') {
  const pem = fs.existsSync(PUB) ? fs.readFileSync(PUB, 'utf8') : undefined;
  const r = verify(rest[0], pem);
  console.log(r.ok ? r.data : (r.data ? Object.assign({ loi: r.msg }, r.data) : r.msg));
} else {
  console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]);
}

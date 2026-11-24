/* Đóng gói thành dist/LopHocChung/LopHocChung.exe (Node.js Single Executable Application).
 * Chạy: node build.js   — cần Node 22+ và mạng lần đầu để tải công cụ postject qua npx.
 * Giao diện (public/*) được nhúng vào file .exe; dữ liệu (BaiGiang, KetQua, TuHoc) tạo cạnh file .exe khi chạy.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = __dirname;
const out = path.join(root, 'dist', 'LopHocChung');
const work = path.join(root, 'dist', '.build');
// Không xoá cả thư mục dist: BaiGiang, KetQua, TuHoc, cai-dat.json nằm cạnh file .exe là dữ liệu thật của thầy cô.
// Chỉ thay file chương trình, hướng dẫn và công cụ offline.
fs.rmSync(work, { recursive: true, force: true });
fs.rmSync(path.join(out, 'CongCu'), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(work, { recursive: true });

// 1) Gộp các file mã nguồn thành một file (SEA chỉ nạp được thư viện có sẵn của Node).
const local = ['./assets', './progress', './hotspot', './captive', './games', './license'];
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (!/PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----/.test(fs.readFileSync(path.join(root, 'license.js'), 'utf8')))
  throw new Error('license.js chưa có khoá công khai. Chạy: node tools/tao-ma-kich-hoat.js khoi-tao');
const wrap = name => `__mods[${JSON.stringify(name)}]=function(module,exports,require){\n${fs.readFileSync(path.join(root, name + '.js'), 'utf8')}\n};\n`;
const pkgMod = `__mods["./package.json"]=function(module){module.exports=${JSON.stringify({ name: pkg.name, version: pkg.version })}};\n`;
const bundle = `'use strict';
const __mods={},__cache={};
const __nodeRequire=require;
function __req(name){if(!__mods[name])return __nodeRequire(name);if(!__cache[name]){const module={exports:{}};__cache[name]=module;__mods[name](module,module.exports,__req)}return __cache[name].exports}
${pkgMod}${local.map(wrap).join('')}
(function(require,module){
${fs.readFileSync(path.join(root, 'server.js'), 'utf8').replace("if (require.main === module) listen(PORT);", 'listen(PORT);')}
})(__req,{exports:{}});
`;
fs.writeFileSync(path.join(work, 'bundle.js'), bundle);

// 2) Blob SEA với giao diện nhúng sẵn.
const assets = {};
for (const name of fs.readdirSync(path.join(root, 'public'))) assets[name] = path.join(root, 'public', name);
fs.writeFileSync(path.join(work, 'sea-config.json'), JSON.stringify({
  main: path.join(work, 'bundle.js'), output: path.join(work, 'sea-prep.blob'), disableExperimentalSEAWarning: true, useCodeCache: false, assets,
}, null, 1));
execFileSync(process.execPath, ['--experimental-sea-config', path.join(work, 'sea-config.json')], { stdio: 'inherit' });

// 3) Chép node.exe và gắn blob vào.
const exe = path.join(out, process.platform === 'win32' ? 'LopHocChung.exe' : 'LopHocChung');
fs.copyFileSync(process.execPath, exe);
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
execFileSync(npx, ['--yes', 'postject@1.0.0-alpha.6', exe, 'NODE_SEA_BLOB', path.join(work, 'sea-prep.blob'),
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', '--overwrite'], { stdio: 'inherit', shell: process.platform === 'win32' });

// 4) Kèm hướng dẫn và 4 công cụ offline (mở được cả khi không chạy chương trình).
fs.copyFileSync(path.join(root, 'HUONG-DAN.txt'), path.join(out, 'HUONG-DAN.txt'));
fs.mkdirSync(path.join(out, 'CongCu'), { recursive: true });
for (const name of fs.readdirSync(path.join(root, 'public')).filter(n => n.startsWith('cong-cu-'))) {
  fs.copyFileSync(path.join(root, 'public', name), path.join(out, 'CongCu', name.replace(/^cong-cu-/, '')));
}
// 5) Bài mẫu trống để thầy cô tự điền: để riêng, không tự cài vào Thư viện (nhập bằng "Nhập file bài giảng").
fs.mkdirSync(path.join(out, 'MauTrong'), { recursive: true });
for (const name of fs.readdirSync(path.join(root, 'mau-trong'))) fs.copyFileSync(path.join(root, 'mau-trong', name), path.join(out, 'MauTrong', name));
fs.copyFileSync(path.join(root, 'DIEU-KHOAN-SU-DUNG.txt'), path.join(out, 'DIEU-KHOAN-SU-DUNG.txt'));
// Node.js nằm trong file .exe: phải kèm giấy phép MIT của Node và các thư viện đi kèm.
fs.rmSync(path.join(out, 'GiayPhep'), { recursive: true, force: true });
fs.cpSync(path.join(root, 'third-party'), path.join(out, 'GiayPhep'), { recursive: true });
fs.rmSync(path.join(out, 'GiayPhep', '.node-version'), { force: true });
const licNode = fs.readFileSync(path.join(root, 'third-party', '.node-version'), 'utf8').trim();
if (licNode !== process.version) console.warn(`\n⚠ Giấy phép Node trong third-party/ là của ${licNode}, đang đóng gói bằng Node ${process.version}: tải lại file giấy phép (xem third-party/README.txt).`);
fs.rmSync(work, { recursive: true, force: true });
console.log('\nĐã tạo', exe, `(${(fs.statSync(exe).size / 1024 / 1024).toFixed(0)} MB)`);

// 6) Bản phát hành để bán: thư mục sạch (KHÔNG lấy BaiGiang, KetQua, TuHoc, cai-dat.json đang có trong dist) rồi nén .zip.
//    Bài mẫu tự cài vào BaiGiang ở lần mở đầu tiên trên máy khách.
const relName = `LopHocChung-${pkg.version}`;
const rel = path.join(root, 'dist', 'phat-hanh', relName);
fs.rmSync(path.dirname(rel), { recursive: true, force: true });
fs.mkdirSync(rel, { recursive: true });
for (const name of [path.basename(exe), 'HUONG-DAN.txt', 'DIEU-KHOAN-SU-DUNG.txt']) fs.copyFileSync(path.join(out, name), path.join(rel, name));
for (const dir of ['CongCu', 'MauTrong', 'GiayPhep']) fs.cpSync(path.join(out, dir), path.join(rel, dir), { recursive: true });
fs.writeFileSync(path.join(rel, 'PHIEN-BAN.txt'), `Lớp học chung ${pkg.version}\r\nNgày đóng gói: ${new Date().toISOString().slice(0, 10)}\r\n`);
const zip = path.join(root, 'dist', `${relName}-windows.zip`);
fs.rmSync(zip, { force: true });
if (process.platform === 'win32') {
  execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${rel}' -DestinationPath '${zip}' -Force`], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-qr', zip, relName], { cwd: path.dirname(rel), stdio: 'inherit' });
}
console.log('Bản phát hành:', zip, `(${(fs.statSync(zip).size / 1024 / 1024).toFixed(0)} MB)`);

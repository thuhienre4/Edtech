/* Đóng gói thành dist/LopHocChung/LopHocChung.exe (Node.js Single Executable Application).
 * Chạy: node build.js   — cần Node 22+ và mạng lần đầu để tải công cụ postject qua npx.
 * Giao diện (public/*) được nhúng vào file .exe; dữ liệu (BaiGiang, KetQua, TuHoc) tạo cạnh file .exe khi chạy.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const root = __dirname;
const out = path.join(root, 'dist', 'LopHocChung');
// Gộp mã trong một thư mục tạm, chạy công cụ SEA ngay tại đó với tên file tương đối:
// file .exe không chứa đường dẫn thư mục trên máy đóng gói (c:\Campaigns\…, tên người dùng…).
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lhc-build-'));
// Không xoá cả thư mục dist: BaiGiang, KetQua, TuHoc, cai-dat.json nằm cạnh file .exe là dữ liệu thật của thầy cô.
// Chỉ thay file chương trình, hướng dẫn và công cụ offline.
fs.rmSync(path.join(out, 'CongCu'), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// 1) Gộp các file mã nguồn thành một file (SEA chỉ nạp được thư viện có sẵn của Node).
const local = ['./assets', './progress', './hotspot', './captive', './games', './license', './trinhchieu'];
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
if (bundle.includes('LOPHOC_TEST_REMOTE') && !/const TEST_REMOTE = !IS_EXE &&/.test(bundle)) throw new Error('Chế độ kiểm thử phải bị tắt trong file .exe (IS_EXE).');
fs.writeFileSync(path.join(work, 'bundle.js'), bundle);

// 2) Blob SEA với giao diện nhúng sẵn (chép vào thư mục tạm, khai báo bằng đường dẫn tương đối).
const assets = {};
fs.mkdirSync(path.join(work, 'public'));
for (const name of fs.readdirSync(path.join(root, 'public'))) {
  fs.copyFileSync(path.join(root, 'public', name), path.join(work, 'public', name));
  assets[name] = `public/${name}`;
}
fs.writeFileSync(path.join(work, 'sea-config.json'), JSON.stringify({
  main: 'bundle.js', output: 'sea-prep.blob', disableExperimentalSEAWarning: true, useCodeCache: false, assets,
}, null, 1));
execFileSync(process.execPath, ['--experimental-sea-config', 'sea-config.json'], { stdio: 'inherit', cwd: work });

// 3) Chép node.exe và gắn blob vào.
const exe = path.join(out, process.platform === 'win32' ? 'LopHocChung.exe' : 'LopHocChung');
fs.copyFileSync(process.execPath, exe);
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
execFileSync(npx, ['--yes', 'postject@1.0.0-alpha.6', exe, 'NODE_SEA_BLOB', 'sea-prep.blob',
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', '--overwrite'], { stdio: 'inherit', shell: process.platform === 'win32', cwd: work });

// Kiểm tra: trong file .exe không còn đường dẫn của máy đóng gói.
const bin = fs.readFileSync(exe);
for (const p of [root, work, os.homedir()]) {
  for (const v of [p, p.toLowerCase(), p.charAt(0).toLowerCase() + p.slice(1)]) {
    for (const enc of ['utf8', 'utf16le']) if (bin.includes(Buffer.from(v, enc))) throw new Error(`File .exe còn chứa đường dẫn "${v}" của máy đóng gói.`);
  }
}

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
// PHIEN-BAN.txt: số phiên bản, ngày đóng gói và "Thay đổi trong …" (viết cho thầy cô, lấy từ THAY-DOI.txt).
const notes = fs.existsSync(path.join(root, 'THAY-DOI.txt')) ? '\r\n' + fs.readFileSync(path.join(root, 'THAY-DOI.txt'), 'utf8').replace(/^\ufeff/, '').replace(/\r?\n/g, '\r\n').trim() + '\r\n' : '';
const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
fs.writeFileSync(path.join(rel, 'PHIEN-BAN.txt'), `Lớp học chung ${pkg.version}\r\nNgày đóng gói: ${today}\r\n${notes}`);
if (/\[ĐIỀN /.test(fs.readFileSync(path.join(rel, 'DIEU-KHOAN-SU-DUNG.txt'), 'utf8'))) console.warn('\n⚠ DIEU-KHOAN-SU-DUNG.txt còn chỗ trống [ĐIỀN …]: chưa phải bản phát hành cuối.');

/* File .zip viết bằng zlib có sẵn: tên file trong .zip dùng dấu "/" (Compress-Archive của Windows PowerShell 5 ghi "\",
 * giải nén trên máy khác ra một đống file tên dài thay vì thư mục) và đánh dấu tên UTF-8 cho chữ Việt. */
function writeZip(zipFile, folder, prefix) {
  const files = [];
  (function walk(dir, rel) {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name), r = rel ? `${rel}/${name}` : name;
      if (fs.statSync(full).isDirectory()) walk(full, r); else files.push({ full, name: `${prefix}/${r}` });
    }
  })(folder, '');
  const fd = fs.openSync(zipFile, 'w'), central = [];
  let off = 0;
  const dosTime = t => ((t.getHours() << 11) | (t.getMinutes() << 5) | (t.getSeconds() >> 1)) & 0xffff;
  const dosDate = t => (((t.getFullYear() - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate()) & 0xffff;
  for (const f of files) {
    const data = fs.readFileSync(f.full), packed = zlib.deflateRawSync(data, { level: 9 }), crc = zlib.crc32(data);
    const name = Buffer.from(f.name, 'utf8'), mt = fs.statSync(f.full).mtime;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime(mt), 10); local.writeUInt16LE(dosDate(mt), 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    fs.writeSync(fd, local); fs.writeSync(fd, name); fs.writeSync(fd, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(dosTime(mt), 12); c.writeUInt16LE(dosDate(mt), 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed.length, 20);
    c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    central.push(Buffer.concat([c, name]));
    off += 30 + name.length + packed.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  fs.writeSync(fd, cd); fs.writeSync(fd, end); fs.closeSync(fd);
  return files.length;
}
const zip = path.join(root, 'dist', `LopHocChung-${pkg.version.replace(/\./g, '_')}-windows.zip`);
fs.rmSync(zip, { force: true });
const n = writeZip(zip, rel, relName);
console.log('Bản phát hành:', zip, `(${n} file, ${(fs.statSync(zip).size / 1024 / 1024).toFixed(0)} MB)`);

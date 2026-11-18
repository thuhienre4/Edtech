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
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(work, { recursive: true });

// 1) Gộp các file mã nguồn thành một file (SEA chỉ nạp được thư viện có sẵn của Node).
const local = ['./assets', './progress', './hotspot', './captive'];
const wrap = name => `__mods[${JSON.stringify(name)}]=function(module,exports,require){\n${fs.readFileSync(path.join(root, name + '.js'), 'utf8')}\n};\n`;
const bundle = `'use strict';
const __mods={},__cache={};
const __nodeRequire=require;
function __req(name){if(!__mods[name])return __nodeRequire(name);if(!__cache[name]){const module={exports:{}};__cache[name]=module;__mods[name](module,module.exports,__req)}return __cache[name].exports}
${local.map(wrap).join('')}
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
fs.rmSync(work, { recursive: true, force: true });
console.log('\nĐã tạo', exe, `(${(fs.statSync(exe).size / 1024 / 1024).toFixed(0)} MB)`);

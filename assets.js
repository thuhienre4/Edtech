/* Giao diện và bài mẫu: đọc từ thư mục public/ khi chạy bằng Node, hoặc từ phần nhúng sẵn trong file .exe. */
'use strict';
const fs = require('fs');
const path = require('path');

let sea = null;
try { sea = require('node:sea'); if (!sea.isSea()) sea = null; } catch (e) { sea = null; }

const cache = {};
function page(name) {
  if (cache[name] && sea) return cache[name];
  const text = sea ? sea.getAsset(name, 'utf8') : fs.readFileSync(path.join(__dirname, 'public', name), 'utf8');
  cache[name] = text;
  return text;
}

function installSample(lessonsDir) {
  const text = page('bai-mau.lophoc');
  fs.mkdirSync(lessonsDir, { recursive: true });
  fs.writeFileSync(path.join(lessonsDir, 'bai-mau-lam-chu-24-gio.lophoc'), text);
  fs.writeFileSync(path.join(lessonsDir, 'hd8-ren-luyen-pham-chat.lophoc'), page('bai-hd8.lophoc'));
}

module.exports = { page, installSample };

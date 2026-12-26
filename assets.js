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

// Bài mẫu đi kèm chương trình. Mỗi bài chỉ cài một lần (ghi lại trong _bai-mau.json),
// nên thầy cô xoá bài mẫu thì bài đó không tự hiện lại; bài mẫu mới ở bản sau vẫn được thêm vào kho cũ.
const SAMPLES = [
  ['bai-mau.lophoc', 'bai-mau-lam-chu-24-gio.lophoc'],
  ['bai-hd8.lophoc', 'hd8-ren-luyen-pham-chat.lophoc'],
  ['bai-hdtn10-cd4.lophoc', 'hdtn10-chu-de-4-chu-dong-tu-tin.lophoc'],
  ['bai-hdtn11-cd4.lophoc', 'hdtn11-chu-de-4-ca-nha-cung-giai.lophoc'],
  ['bai-hdtn11-cd4-tro-choi.lophoc', 'hdtn11-chu-de-4-dau-truong-gia-dinh.lophoc'],
  ['bai-hdtn-ai-hoc-tap.lophoc', 'hdtn-thpt-dung-ai-thong-minh-trong-hoc-tap.lophoc'],
  ['bai-hdtn12-cd4.lophoc', 'hdtn12-chu-de-4-trach-nhiem-voi-gia-dinh.lophoc'],
  ['bai-khoi-dong.lophoc', 'khoi-dong-vui-5-tro-choi.lophoc'],
  ['bai-kns-1.lophoc', 'kns-1-khoi-dong-tong-hop.lophoc'],
  ['bai-kns-2.lophoc', 'kns-2-an-toan-quanh-em.lophoc'],
  ['bai-kns-3.lophoc', 'kns-3-an-toan-tren-mang.lophoc'],
  ['bai-kns-4.lophoc', 'kns-4-giao-tiep-hop-tac.lophoc'],
  ['bai-kns-5.lophoc', 'kns-5-cam-xuc-cang-thang.lophoc'],
  ['bai-thpt-1.lophoc', 'thpt-1-lua-dao-truc-tuyen-deepfake.lophoc'],
  ['bai-thpt-2.lophoc', 'thpt-2-thuoc-la-dien-tu-chat-gay-nghien.lophoc'],
  ['bai-thpt-3.lophoc', 'thpt-3-ap-luc-suc-khoe-tinh-than.lophoc'],
  ['bai-thpt-4.lophoc', 'thpt-4-dung-ai-trung-thuc.lophoc'],
  ['bai-thpt-5.lophoc', 'thpt-5-quan-li-tien-vay-online-ca-do.lophoc'],
  ['bai-thpt-6.lophoc', 'thpt-6-ung-pho-thien-tai-bien-doi-khi-hau.lophoc']
];
const OLD_SAMPLES = ['bai-mau.lophoc', 'bai-hd8.lophoc'];   // có từ trước khi có _bai-mau.json

function installSample(lessonsDir) {
  fs.mkdirSync(lessonsDir, { recursive: true });
  const marker = path.join(lessonsDir, '_bai-mau.json');
  let done;
  try { done = JSON.parse(fs.readFileSync(marker, 'utf8')); } catch (e) { done = null; }
  if (!Array.isArray(done)) {
    const empty = !fs.readdirSync(lessonsDir).some(n => n.endsWith('.lophoc'));
    done = empty ? [] : OLD_SAMPLES.slice();
  }
  for (const [asset, file] of SAMPLES) {
    if (done.includes(asset)) continue;
    const dest = path.join(lessonsDir, file);
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, page(asset));
    done.push(asset);
  }
  fs.writeFileSync(marker, JSON.stringify(done, null, 1));
}

module.exports = { page, installSample };

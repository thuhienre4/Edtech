/* Xuất một bài .lophoc thành MỘT file .html trình chiếu, chạy offline, không cần app.
 * Học sinh không dùng điện thoại: các trò chơi chuyển thành bản giáo viên điều khiển trên máy chiếu
 * (bình chọn giơ tay, đua tên lửa bấm phím 1–4, vòng quay tên, đám mây từ giáo viên gõ…).
 *
 *   node tools/xuat-html.js <bai.lophoc> [file-ra.html]
 *   Bỏ file-ra → dist/XuatHTML/<tên bài>.html
 */
'use strict';
const fs = require('fs');
const path = require('path');
const assets = require('../assets');
const { presentationHTML } = require('../trinhchieu');   // trong app: nút “Trình chiếu HTML” trên thẻ bài

const [src, dest] = process.argv.slice(2);
if (!src) { console.error('Cách dùng: node tools/xuat-html.js <bai.lophoc> [file-ra.html]'); process.exit(1); }
const lesson = JSON.parse(fs.readFileSync(src, 'utf8'));
const html = presentationHTML(assets, lesson);

const slug = String(lesson.title || 'bai-giang').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const out = dest || path.join(__dirname, '..', 'dist', 'XuatHTML', slug + '.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('Đã xuất', lesson.slides.length, 'slide →', path.resolve(out));

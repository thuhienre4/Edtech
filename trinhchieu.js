/* Bài .lophoc → MỘT file .html trình chiếu chạy offline, không cần app.
 * Học sinh không dùng điện thoại: trò chơi chuyển sang bản giáo viên điều khiển trên máy chiếu
 * (bình chọn giơ tay, đua tên lửa bấm phím 1–4, vòng quay tên, đám mây từ giáo viên gõ…).
 * Mẫu giao diện: public/trinh-chieu-mau.html. */
'use strict';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function presentationHTML(assets, lesson) {
  if (!lesson || !Array.isArray(lesson.slides) || !lesson.slides.length) throw new Error('Bài không có slide');
  const data = JSON.stringify({ title: lesson.title || '', subject: lesson.subject || '', slides: lesson.slides })
    .replace(/</g, '\\u003c');   // chặn </script> trong nội dung bài
  // Dùng hàm thay thế để ký tự $ trong nội dung bài không bị hiểu nhầm.
  return assets.page('trinh-chieu-mau.html')
    .replace('/*__TITLE__*/', () => esc(lesson.title || 'Bài giảng'))
    .replace('/*__BAI__*/null', () => data);
}

module.exports = { presentationHTML };

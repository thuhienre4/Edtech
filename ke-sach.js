// Kệ sách ở trang chủ: mỗi cuốn là một phần mềm, phòng lab hoặc game. Thêm, bớt, sửa sách ở đây rồi chạy: node xuat-web.js
// ke: kệ 1 hoặc 2 · nhan: chữ ở chân gáy · nen/chu: màu bìa và chữ · chan/chuChan: màu chân gáy · rong (px), cao (%)
// Tranh bìa nằm trong hinh-ve.json, theo tên id
const HINH = require('./hinh-ve.json');
const EL = 'https://enginelab.space/';
const SACH = [
  { id: 'enginelab', ke: 1, ten: 'EngineLab AI', mon: 'Môn Công nghệ lớp 10, 11, 12', nhan: '10–12', nen: '#c93f2b', chu: '#fff4dc', chan: '#fff4dc', chuChan: '#a82d1b', rong: 150, cao: 96,
    moTa: 'Mô hình 3D và phòng lab theo hình trong sách. Giáo viên tạo đề từ nhiều bài, giao cho lớp và theo dõi; học sinh tự làm lab, xem tiến độ.',
    can: 'Trình duyệt và Internet', nut: 'Dùng thử ngay', link: EL, them: 'engine-lab.html', anh: 'video-enginelab', w: 1280, h: 720, alt: 'Mô hình hệ thống phanh dầu trong EngineLab', video: true },
  { id: 'hop-chieu', ke: 1, hinh: 'hop', ten: 'Hộp chiếu 3D', mon: 'Phòng lab Công nghệ 10', nhan: 'Lab', nen: '#f0b330', chu: '#1d2230', chan: '#1d2230', chuChan: '#f0b330', rong: 112, cao: 84,
    moTa: 'Chiếu vật thể lên ba mặt phẳng, mở hộp thành bản vẽ, rồi tự xếp hình chiếu và chọn nét khuất.',
    can: 'Trình duyệt và Internet', nut: 'Mở trong EngineLab', link: EL, them: 'engine-lab.html', anh: 'hop-chieu', w: 1200, h: 750, alt: 'Phòng lab Hộp chiếu 3D' },
  { id: 'cat-vat-the', ke: 1, hinh: 'cat', ten: 'Cắt vật thể', mon: 'Phòng lab Công nghệ 10', nhan: 'Lab', nen: '#1f5b43', chu: '#fbeed3', chan: '#fbeed3', chuChan: '#1f5b43', rong: 120, cao: 90,
    moTa: 'Kéo mặt phẳng cắt qua vật thể để thấy hình cắt hiện ra.',
    can: 'Trình duyệt và Internet', nut: 'Mở trong EngineLab', link: EL, them: 'engine-lab.html', anh: 'cat-vat-the', w: 1200, h: 750, alt: 'Phòng lab Xưởng cắt vật thể' },
  { id: 'mat-bang', ke: 1, hinh: 'nha', ten: 'Mặt bằng ngôi nhà', mon: 'Phòng lab Công nghệ 10', nhan: 'Lab', nen: '#a8cbea', chu: '#1d2a4a', chan: '#1d2a4a', chuChan: '#a8cbea', rong: 118, cao: 80,
    moTa: 'Đặt cửa đi, cửa sổ vào đúng chỗ trên bản vẽ mặt bằng.',
    can: 'Trình duyệt và Internet', nut: 'Mở trong EngineLab', link: EL, them: 'engine-lab.html', anh: 'mat-bang', w: 1200, h: 750, alt: 'Phòng lab Mặt bằng ngôi nhà' },
  { id: 'den-cau-thang', ke: 1, hinh: 'den', ten: 'Đèn cầu thang', mon: 'Phòng lab Công nghệ', nhan: 'Lab', nen: '#2f49b4', chu: '#ffffff', chan: '#fbeed3', chuChan: '#2f49b4', rong: 112, cao: 88,
    moTa: 'Đấu mạch đèn cầu thang theo sáu bước an toàn.',
    can: 'Trình duyệt và Internet', nut: 'Mở trong EngineLab', link: EL, them: 'engine-lab.html', anh: 'den-cau-thang', w: 1200, h: 750, alt: 'Phòng lab Mạch đèn cầu thang' },
  { id: 'lop-hoc-chung', ke: 2, hinh: 'lop', ten: 'Lớp học chung', mon: 'Mọi môn, dùng được khi mất mạng', nhan: '30 ngày', nen: '#2f49b4', chu: '#ffffff', chan: '#f0b330', chuChan: '#1d2230', rong: 170, cao: 94,
    moTa: 'Laptop phát Wi-Fi cho lớp, học sinh quét mã rồi trả lời bằng điện thoại. Hết buổi có file điểm Excel.',
    can: 'Laptop Windows 10 hoặc 11', nut: 'Nhận bản dùng thử 30 ngày', link: 'san-pham.html?can=dung-thu', them: 'lop-hoc-chung.html', anh: 'man-chieu', w: 1200, h: 750, alt: 'Màn hình giáo viên khi cả lớp trả lời' },
  { id: 'giang-sinh', ke: 2, hinh: 'gs', ten: 'Giáng sinh nhà mình', mon: 'Game HĐTN-HN 10, Chủ đề 5', nhan: 'Lớp 10', nen: '#1f5b43', chu: '#fbeed3', chan: '#c93f2b', chuChan: '#ffffff', rong: 132, cao: 86,
    moTa: 'Nhập vai người con, đi khắp ngôi nhà đón Giáng sinh qua 5 trạm. Mỗi lựa chọn đúng làm "Ngọn lửa gia đình" ấm hơn.',
    can: 'Trình duyệt và Internet', nut: 'Chơi miễn phí', link: 'https://thuhienre4.itch.io/cd5hdtnhn10', them: 'game-hdtn.html', anh: 'game-giang-sinh', w: 1200, h: 675, alt: 'Phòng khách trong game Giáng sinh nhà mình' },
  { id: 'phuong-xanh', ke: 2, hinh: 'px', ten: 'Phường Xanh', mon: 'Game HĐTN-HN 11, Chủ đề 5', nhan: 'Lớp 11', nen: '#f1b0bb', chu: '#4a1f3d', chan: '#4a1f3d', chuChan: '#f1b0bb', rong: 128, cao: 82,
    moTa: 'Làm Đại sứ cộng đồng trẻ, giúp khu phố đang xuống cấp hồi sinh qua 4 chặng, khoảng 39 đến 49 phút.',
    can: 'Trình duyệt và Internet', nut: 'Chơi miễn phí', link: 'https://thuhienre4.itch.io/cd5xaydungcongdonghdtnhn11', them: 'game-hdtn.html', anh: 'game-phuong-xanh', w: 1200, h: 675, alt: 'Khu phố trong game Phường Xanh' }
];
const ngoai = l => /^https?:/.test(l) ? ' target="_blank" rel="noopener"' : '';
const sach = (s, i) => `<button type="button" class="sach${i ? '' : ' mo'}" aria-pressed="${!i}" aria-controls="xem-${s.id}" data-sach="${s.id}" style="background:${s.nen};color:${s.chu};--r:${s.rong}px;--c:${s.cao}%"><span class="ten">${s.ten}</span><span class="chan" style="background:${s.chan};color:${s.chuChan}">${s.nhan}</span><svg class="hinh" viewBox="0 0 200 184" aria-hidden="true">${HINH.bia[s.hinh || s.id]}</svg></button>`;
const xem = (s, i) => {
  const img = `<img src="anh/${s.anh}.webp" width="${s.w}" height="${s.h}" alt="${s.alt}"${i ? ' loading="lazy"' : ' fetchpriority="high"'}>`;
  return `<section class="ct" id="xem-${s.id}"${i ? ' hidden' : ''}><div class="ct-chu"><p class="mon">${s.mon}</p><h2>${s.ten}</h2><p>${s.moTa}</p><p class="phu">Cần có: <span>${s.can}</span></p><div class="nuts"><a class="nut" href="${s.link}"${ngoai(s.link)}>${s.nut}</a><a class="nut-phu" href="${s.them}">Xem chi tiết</a></div></div><div class="ct-anh">${s.video ? `<div id="film" class="khung"><a href="https://www.youtube.com/watch?v=LjgG4fpqfSU" target="_blank" rel="noopener">${img}<span class="play"><svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true"><path d="M1 1l14 8-14 8z" fill="#f0b330"/></svg><span>Xem video 1:36</span></span></a></div>` : `<div class="khung">${img}</div>`}</div></section>`;
};
const ngan = (k, x) => `<div class="ngan">${SACH.map((s, i) => s.ke === k ? sach(s, i) : '').join('')}${x}</div>`;
module.exports = {
  cu: HINH.cu,
  keSach: () => ngan(1, HINH.cay) + ngan(2, `<a class="sach nga" href="gop-y.html" style="background:#ee7f2e;color:#1d2230"><span class="ten">Góp ý</span><span class="chan" style="background:#1d2230;color:#ee7f2e">Viết</span></a>` + HINH.diaCau) + SACH.map(xem).join('\n')
};

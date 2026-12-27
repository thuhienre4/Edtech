# Website giới thiệu sản phẩm

Website bán hai phần mềm hỗ trợ dạy học:

- **Lớp học chung Offline**: cả lớp trả lời bằng điện thoại qua Wi-Fi của lớp, không cần Internet.
- **EngineLab Công nghệ**: học và dạy môn Công nghệ THPT lớp 10–12 với mô hình 3D, thí nghiệm ảo, trợ lí AI, phòng quiz và kho đề.

## Thư mục

| Đường dẫn | Nội dung |
|---|---|
| `docs/` | Website hoàn chỉnh, đưa thẳng lên mạng được |
| `src/` | Trang gốc để sửa |
| `ke-sach.js`, `hinh-ve.json` | Các cuốn sách trên kệ ở trang chủ: tên, lời giới thiệu, nút, hình bìa |
| `giao-dien.css` | Giao diện chung của mọi trang (nền tối, nền sáng) |
| `en.json` | Bản tiếng Anh của từng câu |
| `thong-tin.json` | Giá, số Zalo, email, tên người bán: **chỗ duy nhất cần điền** |
| `xuat-web.js` | Điền `thong-tin.json` vào các trang trong `src/` rồi xuất ra `docs/` |

## Sửa và cập nhật

1. Sửa `thong-tin.json` hoặc các trang trong `src/`.
2. Chạy `node xuat-web.js` để tạo lại `docs/`.
3. Commit và push.

Ô nào trong `thong-tin.json` còn trống sẽ hiện khung đỏ "điền ..." trên web.

## Đưa lên mạng

- **GitHub Pages**: Settings → Pages → Branch `main`, thư mục `/docs` → Save. Web chạy tại `https://thuhienre4.github.io/Edtech/`.
- **Netlify**: kéo thả thư mục `docs` vào app.netlify.com/drop. Form đặt hàng và đăng ký chỉ nhận được đơn khi chạy trên Netlify (xem trong mục Forms).

## Các trang

- `src/index.html`: trang chủ kệ sách, bấm một cuốn để xem phần giới thiệu; ảnh giao diện ở `docs/anh/`
- `src/engine-lab.html`, `src/lop-hoc-chung.html`, `src/game-hdtn.html`: trang chi tiết từng sản phẩm
- `src/san-pham.html`: trang Liên hệ, phiếu xin dùng thử và hỏi giá (`?can=dung-thu` chọn sẵn nhu cầu)
- Menu bên trái, chân trang và dữ liệu cho Google (schema.org) nằm trong `xuat-web.js`
- `src/gop-y.html`: gửi góp ý. Góp ý chỉ hiện trên web khi người gửi cho phép và đã được duyệt ở `/quan-tri`

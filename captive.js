/* "lophoc.vn" và trang tự bật khi điện thoại vào Wi-Fi lớp do laptop phát.
 *
 * Trên mạng điểm phát sóng của Windows, điện thoại hỏi tên miền qua 192.168.137.1. Một DNS nhỏ ở đó trả lời mọi tên
 * bằng chính laptop (không có Internet nên không mất gì), vì vậy:
 *   - học sinh gõ lophoc.vn là vào lớp;
 *   - điện thoại kiểm tra "có Internet không" (generate_204, hotspot-detect…), nhận trang lớp học và tự bật trang đăng nhập.
 * Nếu Windows đang giữ cổng 53, DNS không chạy và màn giáo viên đơn giản không nhắc "lophoc.vn".
 */
'use strict';
const dgram = require('dgram');

const NAME = 'lophoc.vn';

/* Trả lời một gói DNS: câu hỏi kiểu A nhận địa chỉ `ip`, kiểu khác nhận câu trả lời rỗng. */
function answer(query, ip) {
  if (query.length < 12) return null;
  let off = 12;
  const labels = [];
  while (off < query.length && query[off] !== 0) { const len = query[off]; labels.push(query.slice(off + 1, off + 1 + len).toString('latin1')); off += len + 1; }
  if (off + 5 > query.length) return null;
  const qtype = query.readUInt16BE(off + 1), qclass = query.readUInt16BE(off + 3);
  const question = query.slice(12, off + 5);
  const isA = qtype === 1 && qclass === 1;
  const header = Buffer.alloc(12);
  query.copy(header, 0, 0, 2);                                   // id
  header.writeUInt16BE(0x8180 | (query.readUInt16BE(2) & 0x0100), 2);   // response, recursion available, keep RD
  header.writeUInt16BE(1, 4);                                    // questions
  header.writeUInt16BE(isA ? 1 : 0, 6);                          // answers
  const parts = [header, question];
  if (isA) {
    const rr = Buffer.alloc(16);
    rr.writeUInt16BE(0xc00c, 0); rr.writeUInt16BE(1, 2); rr.writeUInt16BE(1, 4); rr.writeUInt32BE(60, 6); rr.writeUInt16BE(4, 10);
    ip.split('.').forEach((n, i) => rr.writeUInt8(Number(n), 12 + i));
    parts.push(rr);
  }
  return { packet: Buffer.concat(parts), name: labels.join('.').toLowerCase(), type: qtype };
}

function createCaptive(ip, onChange) {
  const status = { dns: false, http80: false, error: '' };
  let socket = null, retry = null;
  function start(httpPort) {
    status.http80 = httpPort === 80;
    if (socket) return;
    socket = dgram.createSocket('udp4');
    socket.on('message', (msg, rinfo) => {
      const reply = answer(msg, ip);
      if (reply) socket.send(reply.packet, rinfo.port, rinfo.address);
    });
    socket.on('error', err => {
      status.dns = false; status.error = err.code || err.message;
      try { socket.close(); } catch (e) { /* đã đóng */ }
      socket = null; onChange();
      clearTimeout(retry); retry = setTimeout(() => start(httpPort), 30000);   // địa chỉ 192.168.137.1 xuất hiện khi Wi-Fi lớp bật
      if (retry.unref) retry.unref();
    });
    socket.bind(53, ip, () => { status.dns = true; status.error = ''; onChange(); });
  }
  function stop() { clearTimeout(retry); if (socket) { try { socket.close(); } catch (e) { } socket = null; } status.dns = false; onChange(); }
  return { start, stop, status };
}

/* Câu hỏi "có Internet không" của điện thoại hoặc tên miền lạ: chuyển về trang lớp học. */
function shouldRedirect(host, pathname, knownHosts) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '');
  if (!h || knownHosts.has(h) || h === NAME || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h === 'localhost') return false;
  return !/^\/(api|events|img|common\.js|qrkit\.js|i18n)/.test(pathname);
}

/* Câu trả lời "có Internet" đúng như máy chủ thật của từng hệ điều hành. Dùng cho điện thoại đã vào lớp (như Wi-Fi quán cà phê
 * sau khi đăng nhập): điện thoại không bật lại trang đăng nhập mỗi lần mở màn hình, không tự đóng cửa sổ lớp học,
 * Android không bỏ Wi-Fi lớp để chuyển sang 4G. null = không phải câu hỏi kiểm tra Internet. */
const APPLE_OK = '<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>';
function probeReply(host, pathname) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, ''), p = String(pathname || '').toLowerCase();
  if (/\/(generate_204|gen_204)$/.test(p)) return { status: 204, body: '' };
  if (/apple\.com$|appleiphonecell\.com$|ibook\.info$|itools\.info$|airport\.us$|thinkdifferent\.us$/.test(h)) return { status: 200, body: APPLE_OK, type: 'text/html' };
  if (p === '/connecttest.txt') return { status: 200, body: 'Microsoft Connect Test', type: 'text/plain' };
  if (p === '/ncsi.txt') return { status: 200, body: 'Microsoft NCSI', type: 'text/plain' };
  if (p === '/success.txt') return { status: 200, body: 'success\n', type: 'text/plain' };
  if (p === '/canonical.html') return { status: 200, body: '<meta http-equiv="refresh" content="0;url=https://support.mozilla.org/kb/captive-portal"/>', type: 'text/html' };
  return null;
}

module.exports = { createCaptive, answer, shouldRedirect, probeReply, NAME };

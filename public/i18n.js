/* Đa ngôn ngữ cho Lớp học chung.
 *
 * Giao diện được viết bằng tiếng Việt. Khi một máy chọn ngôn ngữ khác, chữ trên màn hình (kể cả chữ hiện ra sau,
 * thông báo, hộp alert) được đổi theo bảng dịch bên dưới. Câu chưa có trong bảng giữ nguyên tiếng Việt, nên thiếu
 * bản dịch không bao giờ làm hỏng màn hình. Mỗi máy tự chọn ngôn ngữ (lưu trên máy). Tiếng Việt: không chạy gì cả.
 *
 * Thêm một ngôn ngữ: thêm tên vào NAMES và một bảng LH_I18N.add('<mã>', { 'câu tiếng Việt': 'bản dịch' }).
 * Câu có phần thay đổi: {n} cho số, {} cho chữ bất kỳ; bản dịch dùng {0}, {1}… (đổi được thứ tự) hoặc {} theo thứ tự.
 * Ưu tiên {n}: mẫu càng chặt càng không dịch nhầm vào nội dung bài giảng.
 * Phần tử có translate="no" (hoặc nằm trong) không bị dịch.
 */
(function () {
  const NAMES = { vi: 'Tiếng Việt', en: 'English' };
  const LOCALES = { vi: 'vi-VN', en: 'en-US' };
  const VN = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹầấậẩẫằắặẳẵềếệểễồốộổỗờớợởỡừứựửữ]/i;
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* bỏ qua */ } };

  const tables = {};           // lang → { exact: Map, pat: [[RegExp, string]] }
  const I = { names: NAMES };
  I.lang = (() => { const v = read('lhc-lang'); return v && NAMES[v] ? v : 'vi'; })();
  I.locale = LOCALES[I.lang] || 'vi-VN';

  const norm = s => s.replace(/\s+/g, ' ').trim();
  const escRe = s => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  I.add = (lang, table) => {
    const t = tables[lang] = tables[lang] || { exact: new Map(), pat: [], plain: [] };
    for (const [k0, v] of Object.entries(table)) {
      const k = norm(k0);
      // Câu không có chữ có dấu (vd "Trang 3/10"): nhớ phần đầu để vẫn nhận ra mà dịch.
      if (!VN.test(k)) { const head = k.split(/\{n?\}/)[0]; if (head && !t.plain.includes(head)) t.plain.push(head); }
      if (!/\{n?\}/.test(k)) { t.exact.set(k, v); continue; }
      // {n}: chỉ khớp số (1, 1.440, 12,5, 85%…) — tránh dịch nhầm nội dung bài; {}: khớp chữ bất kỳ.
      const re = new RegExp('^' + k.split(/(\{n?\})/).map(p => (p === '{}' ? '(.+?)' : p === '{n}' ? '(-?\\d[\\d.,]*)' : escRe(p))).join('') + '$');
      let n = 0;
      const val = /\{\d+\}/.test(v) ? v : v.replace(/\{n?\}/g, () => `{${n++}}`);
      t.pat.push([re, val, k.replace(/\{n?\}/g, '').length]);
    }
    t.pat.sort((a, b) => b[2] - a[2]);    // câu dài, cụ thể được thử trước
  };

  function look(core, depth) {
    const t = tables[I.lang];
    if (!t) return null;
    const hit = t.exact.get(core);
    if (hit != null) return hit;
    if (depth > 2) return null;
    for (const [re, val] of t.pat) {
      const m = re.exec(core);
      if (m) return val.replace(/\{(\d+)\}/g, (_, i) => { const g = m[+i + 1] || ''; const s = norm(g); const r = VN.test(s) ? look(s, depth + 1) ?? list(s, depth) : null; return r == null ? g : r; });
    }
    return null;
  }
  /* "a, b, c" mà từng mục đều có trong bảng (ví dụ danh sách lỗi của một slide). */
  function list(s, depth) {
    const parts = s.split(', ');
    if (parts.length < 2) return null;
    const out = parts.map(p => look(p, depth + 1));
    return out.every(x => x != null) ? out.join(', ') : null;
  }
  /* Dịch một câu (giữ khoảng trắng hai đầu). */
  const candidate = s => {
    if (VN.test(s)) return true;
    const t = tables[I.lang], c = s.trim();
    return !!t && t.plain.some(h => c.startsWith(h));
  };
  I.t = s => {
    if (I.lang === 'vi' || s == null) return s;
    s = String(s);
    if (!candidate(s)) return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    const r = look(norm(m[2]), 0);
    return r == null ? s : m[1] + r + m[3];
  };
  I.missing = new Set();     // câu chưa có bản dịch (để soát)

  const skip = el => el && el.closest && el.closest('[translate="no"],script,style,textarea');
  function textNode(n) {
    const v = n.data;
    if (!candidate(v) || skip(n.parentElement)) return;
    const r = I.t(v);
    if (r !== v) n.data = r; else if (VN.test(v)) I.missing.add(norm(v));
  }
  function element(el) {
    if (skip(el)) return;
    for (const a of ATTRS) { const v = el.getAttribute(a); if (v && candidate(v)) { const r = I.t(v); if (r !== v) el.setAttribute(a, r); } }
    if (el.tagName === 'INPUT' && /^(button|submit)$/i.test(el.type) && VN.test(el.value)) el.value = I.t(el.value);
  }
  function walk(root) {
    if (root.nodeType === 3) return textNode(root);
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) element(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? textNode(n) : element(n);
  }
  I.apply = root => { if (I.lang !== 'vi') walk(root || document.documentElement); };

  /* Đổi ngôn ngữ: lưu trên máy rồi tải lại trang (câu trả lời chờ gửi, tên, bài làm đều đã lưu trên máy). */
  I.set = lang => { if (!NAMES[lang] || lang === I.lang) return; write('lhc-lang', lang); location.reload(); };
  /* Nút chọn ngôn ngữ: VI · EN. */
  I.switcher = (cls) => {
    const s = document.createElement('span');
    s.className = 'lhlang' + (cls ? ' ' + cls : ''); s.setAttribute('translate', 'no');
    s.innerHTML = Object.keys(NAMES).map(k => `<button type="button" data-lang="${k}" aria-pressed="${k === I.lang}" title="${NAMES[k]}" lang="${k}">${k.toUpperCase()}</button>`).join('');
    s.onclick = e => { const b = e.target.closest('[data-lang]'); if (b) I.set(b.dataset.lang); };
    return s;
  };
  I.css = '.lhlang{display:inline-flex;border:1.5px solid currentColor;border-radius:999px;overflow:hidden;flex:none;font:700 12px/1 system-ui,sans-serif;opacity:.9}'
    + '.lhlang button{border:0;background:transparent;color:inherit;padding:5px 8px;min-height:28px;font:inherit;cursor:pointer;letter-spacing:.04em}'
    + '.lhlang button[aria-pressed="true"]{background:rgba(127,127,127,.35);background:color-mix(in srgb,currentColor 28%,transparent)}';
  function style() { if (document.getElementById('lhlang-css')) return; const st = document.createElement('style'); st.id = 'lhlang-css'; st.textContent = I.css; (document.head || document.documentElement).appendChild(st); }

  /* Trang đặt <span class="lhslot"></span> ở chỗ muốn có nút chọn ngôn ngữ; nút được điền vào kể cả khi trang vẽ lại. */
  const slots = document.getElementsByClassName('lhslot');
  function fillSlots() { for (const s of slots) if (!s.firstChild) s.appendChild(I.switcher()); }

  function start() {
    style();
    document.documentElement.lang = I.lang;
    fillSlots();
    if (I.lang === 'vi') { new MutationObserver(() => { if (slots.length) fillSlots(); }).observe(document.documentElement, { childList: true, subtree: true }); return; }
    walk(document.documentElement);
    if (document.title) document.title = I.t(document.title);
    new MutationObserver(list => {
      if (slots.length) fillSlots();
      for (const m of list) {
        if (m.type === 'characterData') textNode(m.target);
        else if (m.type === 'attributes') element(m.target);
        else m.addedNodes.forEach(walk);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    for (const f of ['alert', 'confirm', 'prompt']) { const o = window[f]; if (o) window[f] = (msg, ...rest) => o.call(window, I.t(msg), ...rest); }
  }
  I.ready = start;
  window.LH_I18N = I;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  if (document.documentElement) document.documentElement.lang = I.lang;
})();

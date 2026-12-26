/* Trò chơi trên lớp: vòng quay may mắn, đua tên lửa, phản xạ nhanh, lật ô bí mật.
 *
 * Mọi quyết định (ai trúng vòng quay, đội nào về đích, ai nhanh nhất) đều do máy chủ đưa ra, điện thoại chỉ hiển thị.
 * Hoạt hình chạy theo đồng hồ máy chủ (at, startAt, goAt) nên màn chiếu và 40 điện thoại quay / đếm ngược cùng nhịp.
 * Điểm trò chơi ghi vào session.resp[slideId][studentId].pts như các câu hỏi, nên bảng xếp hạng và file kết quả tự có.
 */
'use strict';
const crypto = require('crypto');

const TEAM_NAMES = ['Đỏ', 'Xanh', 'Vàng', 'Lục'];
const RACE_PTS = [600, 400, 300, 200];       // theo thứ hạng của đội, chỉ cho bạn đã chạm ít nhất một lần
const REACT_PTS = [500, 400, 300];           // nhất, nhì, ba mỗi lượt; các bạn chạm hợp lệ khác 150
const SOLVE_PTS = [1000, 800, 600];          // đoán ra từ khoá: càng sớm càng nhiều; sau ba bạn đầu 400
const TILE_PTS = 200;
const TAP_RATE = 16;                          // lần chạm mỗi giây tối đa: ngón tay người khó vượt 12, chặn tự động bấm
const REACT_WINDOW = 5000;
const COUNTDOWN = 3500;

/* so đáp án gõ tay: bỏ dấu, hoa thường, khoảng trắng; "Hà Nội / Ha Noi" chấp nhận nhiều cách viết */
const fold = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
const matches = (v, key) => { const f = fold(v); return !!f && String(key || '').split('/').some(k => fold(k) === f); };

module.exports = function createGames({ get, now, clean, httpError, persistSoon }) {
  const S = () => get();
  const students = () => Object.values(S().students);
  const nameOf = id => (S().students[id] || {}).name || '';
  function addPts(s, sid, pts, extra) {
    const box = S().resp[s.id] = S().resp[s.id] || {};
    const a = box[sid] = box[sid] || { pts: 0, at: now() };
    a.pts += pts; Object.assign(a, extra || {});
  }
  const board = (s, n) => Object.entries(S().resp[s.id] || {}).filter(([id]) => S().students[id])
    .sort((a, b) => b[1].pts - a[1].pts).slice(0, n).map(([id, a]) => ({ name: nameOf(id), pts: a.pts }));

  /* ---------- vòng quay may mắn ---------- */
  const wheelItems = s => (s.items || []).map(x => clean(x, 60)).filter(Boolean);
  const wheelLabels = s => (s.mode === 'items' ? wheelItems(s) : students().map(x => x.name));
  function spin(s) {
    const ses = S(), prev = ses.wheel[s.id];
    let labels, idx, sid = null, used;
    if (s.mode === 'items') {
      labels = wheelItems(s);
      if (labels.length < 2) throw httpError(400, 'Vòng quay cần ít nhất 2 ô.');
      used = s.drop && prev && prev.mode === 'items' ? prev.used.filter(i => i < labels.length) : [];
      let pool = labels.map((_, i) => i).filter(i => !used.includes(i));
      if (!pool.length) { used = []; pool = labels.map((_, i) => i); }
      idx = pool[crypto.randomInt(pool.length)];
      used = s.drop ? used.concat(idx) : [];
    } else {
      const list = students();
      if (!list.length) throw httpError(409, 'Chưa có học sinh nào trong lớp.');
      const ids = list.map(x => x.id);
      let picked = (ses.picked[s.id] || []).filter(id => ids.includes(id));
      let pool = ids.filter(id => !picked.includes(id));
      if (!pool.length) { picked = []; pool = ids; }
      sid = pool[crypto.randomInt(pool.length)];
      ses.picked[s.id] = picked.concat(sid);
      labels = list.map(x => x.name); idx = ids.indexOf(sid);
      used = picked.map(id => ids.indexOf(id));          // đã được gọi ở các lượt trước: hiện mờ
    }
    // Góc quay: ít nhất 7 vòng, dừng ở một điểm ngẫu nhiên bên trong lát trúng (không phải luôn ở giữa lát).
    const slice = 360 / labels.length;
    const from = prev ? ((prev.to % 360) + 360) % 360 : 0;
    const rest = (((-(idx + 0.5) * slice + (crypto.randomInt(1000) / 1000 - 0.5) * 0.7 * slice) % 360) + 360) % 360;
    const to = from + 360 * 7 + (((rest - from) % 360) + 360) % 360;
    ses.wheel[s.id] = { seq: (prev ? prev.seq : 0) + 1, mode: s.mode === 'items' ? 'items' : 'names', labels, idx, label: labels[idx], sid, used, from, to, at: now() };
  }
  function wheelView(s, sid) {
    const w = S().wheel[s.id], v = { mode: s.mode === 'items' ? 'items' : 'names', labels: wheelLabels(s) };
    if (w) {
      v.wheel = { seq: w.seq, labels: w.labels, idx: w.idx, label: w.label, used: w.used.filter(i => i !== w.idx),   // ô vừa trúng không bị tô mờ
        from: w.from, to: w.to, at: w.at };
      if (sid === undefined) v.wheel.sid = w.sid; else v.wheel.me = !!w.sid && w.sid === sid;
    }
    return v;
  }

  /* ---------- đua tên lửa ---------- */
  const teamNames = s => { const t = (s.opts || []).map(x => clean(x, 24)).filter(Boolean).slice(0, 4); return t.length >= 2 ? t : TEAM_NAMES.slice(0, 2); };
  const goal = s => ([20, 40, 60, 100, 150].includes(+s.goal) ? +s.goal : 40);     // lần chạm mỗi thành viên để về đích
  function raceGame(s) {
    const g = S().game[s.id] = S().game[s.id] || { kind: 'race', phase: 'ready', team: {}, taps: {}, tot: [], startAt: 0, order: null };
    while (g.tot.length < teamNames(s).length) g.tot.push(0);
    return g;
  }
  function sizes(s, g) {
    const z = teamNames(s).map(() => 0);
    for (const st of students()) { const k = g.team[st.id]; if (k != null && k < z.length) z[k]++; }
    return z;
  }
  /* Chia đội đều theo thứ tự vào lớp; bạn vào muộn được xếp vào đội đang ít người nhất. */
  function assignTeams(s) {
    const g = raceGame(s), z = sizes(s, g);
    for (const st of students()) {
      const k0 = g.team[st.id];
      if (k0 != null && k0 < z.length) continue;
      let k = 0; for (let i = 1; i < z.length; i++) if (z[i] < z[k]) k = i;
      g.team[st.id] = k; z[k]++;
    }
    return g;
  }
  /* Đội đông hay ít người đều công bằng: quãng đường = số lần chạm của cả đội / (số thành viên × mục tiêu). */
  const progress = (s, g) => { const z = sizes(s, g), G = goal(s); return z.map((n, k) => Math.min(1, (g.tot[k] || 0) / (G * Math.max(1, n)))); };
  function raceFinish(s, g) {
    if (g.phase === 'done') return;
    const p = progress(s, g);
    g.order = p.map((_, k) => k).sort((a, b) => p[b] - p[a] || g.tot[b] - g.tot[a]);
    g.phase = 'done'; g.endAt = now();
    for (const [sid, taps] of Object.entries(g.taps)) {
      if (!taps || !S().students[sid]) continue;
      addPts(s, sid, RACE_PTS[g.order.indexOf(g.team[sid])] || 100, { team: g.team[sid], taps });
    }
    persistSoon();
  }
  function raceTap(s, sid, n) {
    const g = raceGame(s);
    if (g.phase !== 'go' || now() < g.startAt - 300) return;
    if (g.team[sid] == null) assignTeams(s);
    const had = g.taps[sid] || 0;
    const cap = Math.floor(Math.max(0, now() - g.startAt) / 1000 * TAP_RATE) + 15;
    const add = Math.max(0, Math.min(Math.floor(Number(n)) || 0, 60, cap - had));
    if (!add) return;
    g.taps[sid] = had + add; g.tot[g.team[sid]] += add;
    if (progress(s, g).some(x => x >= 1)) raceFinish(s, g);
  }
  function raceView(s, sid) {
    const g = S().game[s.id], names = teamNames(s);
    if (!g) return { phase: 'ready', teams: names.map(n => ({ n, p: 0, size: 0 })), goal: goal(s) };
    const p = progress(s, g), z = sizes(s, g);
    const v = { phase: g.phase, startAt: g.startAt, order: g.order, goal: goal(s),
      teams: names.map((n, k) => ({ n, p: Math.round(p[k] * (sid === undefined ? 1000 : 100)) / (sid === undefined ? 1000 : 100), size: z[k] })) };
    if (sid === undefined) {
      v.top = Object.entries(g.taps).filter(([id]) => S().students[id]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, t]) => ({ name: nameOf(id), team: g.team[id], taps: t }));
    } else {
      v.team = g.team[sid]; v.taps = g.taps[sid] || 0;
      const a = (S().resp[s.id] || {})[sid]; if (a) v.pts = a.pts;
    }
    return v;
  }

  /* ---------- phản xạ nhanh ---------- */
  const rounds = s => ([3, 5, 7, 10].includes(+s.goal) ? +s.goal : 5);
  const reactGame = s => (S().game[s.id] = S().game[s.id] || { kind: 'react', round: 0, phase: 'idle', goAt: 0, endAt: 0, res: [] });
  function reactRound(s) {
    const g = reactGame(s);
    if (g.phase === 'wait') return;
    if (g.round >= rounds(s)) throw httpError(409, 'Đã chơi hết các lượt.');
    g.round++; g.phase = 'wait';
    g.goAt = now() + 2000 + crypto.randomInt(1500, 4500);       // không ai đoán trước được lúc chuyển xanh
    g.endAt = g.goAt + REACT_WINDOW; g.res[g.round - 1] = {};
  }
  function reactEnd(s) {
    const g = reactGame(s);
    if (g.phase !== 'wait') return false;
    g.phase = 'show';
    const r = g.res[g.round - 1] || {};
    Object.entries(r).filter(([, ms]) => ms >= 0).sort((a, b) => a[1] - b[1])
      .forEach(([sid], i) => { if (S().students[sid]) addPts(s, sid, REACT_PTS[i] || 150); });
    persistSoon();
    return true;
  }
  /* ms đo trên điện thoại, tính từ lúc chính màn hình đó chuyển xanh: mạng chậm không bị thiệt. */
  function reactTap(s, sid, round, ms) {
    const g = reactGame(s);
    if (g.phase !== 'wait' || Number(round) !== g.round) return;
    const r = g.res[g.round - 1];
    if (r[sid] != null) return;
    ms = Number(ms);
    if (!Number.isFinite(ms) || ms < 90 || now() < g.goAt - 400) ms = -1;     // chạm trước khi xanh, hoặc nhanh hơn khả năng con người
    r[sid] = ms >= 0 ? Math.round(Math.min(ms, REACT_WINDOW)) : -1;
  }
  function reactView(s, sid) {
    const g = S().game[s.id] || { round: 0, phase: 'idle', res: [], goAt: 0, endAt: 0 };
    const v = { phase: g.phase, round: g.round, rounds: rounds(s), goAt: g.goAt, endAt: g.endAt };
    const r = g.res[g.round - 1] || {};
    const list = Object.entries(r).filter(([id, ms]) => ms >= 0 && S().students[id]).sort((a, b) => a[1] - b[1]);
    if (g.phase === 'show') v.list = list.slice(0, sid === undefined ? 10 : 3).map(([id, ms]) => ({ name: nameOf(id), ms }));
    if (sid === undefined) {
      v.n = Object.keys(r).length; v.early = Object.values(r).filter(x => x < 0).length; v.board = board(s, 5);
    } else {
      v.mine = r[sid];
      if (g.phase === 'show' && r[sid] >= 0) { v.rank = list.findIndex(x => x[0] === sid) + 1; v.of = list.length; }
      const mine = g.res.map(x => (x || {})[sid]).filter(x => x >= 0);
      if (mine.length) v.best = Math.min(...mine);
      const a = (S().resp[s.id] || {})[sid]; if (a) v.pts = a.pts;
    }
    return v;
  }

  /* ---------- lật ô bí mật ---------- */
  const tiles = s => (s.pairs || []).filter(p => clean(p[0], 300)).slice(0, 12);
  const revealGame = s => (S().game[s.id] = S().game[s.id] || { kind: 'reveal', open: -1, opened: [], tries: {}, guess: {}, solved: [], done: false });
  function revealAsk(s, k) {
    const g = revealGame(s);
    if (g.done || !(k >= 0 && k < tiles(s).length) || g.opened.includes(k)) return;
    g.open = k; g.tries[k] = g.tries[k] || {};
  }
  function revealOpen(s, k) {
    const g = revealGame(s);
    k = k == null || k < 0 ? g.open : k;
    if (!(k >= 0 && k < tiles(s).length)) return;
    if (!g.opened.includes(k)) g.opened.push(k);
    if (g.open === k) g.open = -1;
  }
  function revealWord(s) { const g = revealGame(s); g.done = true; g.open = -1; g.opened = tiles(s).map((_, i) => i); }
  function revealAnswer(s, sid, k, v) {
    const g = revealGame(s), t = tiles(s)[k];
    if (g.done || g.open !== k || !t || !clean(t[1])) return;
    const tr = g.tries[k] = g.tries[k] || {};
    if (tr[sid] != null) return;
    tr[sid] = matches(v, t[1]);
    if (tr[sid]) addPts(s, sid, TILE_PTS);
    persistSoon();
  }
  function revealGuess(s, sid, v) {
    const g = revealGame(s);
    if (g.done || g.solved.includes(sid) || (g.guess[sid] || 0) >= 3 || !clean(v)) return;
    if (matches(v, s.word)) { g.solved.push(sid); addPts(s, sid, SOLVE_PTS[g.solved.length - 1] || 400); }
    else g.guess[sid] = (g.guess[sid] || 0) + 1;
    persistSoon();
  }
  function revealView(s, sid) {
    const g = S().game[s.id] || { open: -1, opened: [], tries: {}, guess: {}, solved: [], done: false }, t = tiles(s);
    const solved = g.solved.filter(id => S().students[id]);
    const v = { n: t.length, open: g.open, opened: g.opened, done: g.done, solvedN: solved.length };
    if (sid === undefined) {
      v.tiles = t.map((p, k) => { const tr = Object.values(g.tries[k] || {}); return { q: p[0], a: p[1], tried: tr.length, right: tr.filter(Boolean).length }; });
      v.word = s.word; v.solved = solved.map(nameOf);
      v.guessers = new Set(Object.keys(g.guess).concat(solved)).size;
    } else {
      if (g.open >= 0 && t[g.open]) { v.q = t[g.open][0]; v.needAns = !!clean(t[g.open][1]); const tr = (g.tries[g.open] || {})[sid]; if (tr != null) v.mineOk = tr; }
      v.answers = g.opened.map(k => ({ k, a: (t[k] || [])[1] || '' }));
      v.rank = solved.indexOf(sid) + 1; v.left = 3 - (g.guess[sid] || 0);
      if (g.done) { v.word = s.word; v.winners = solved.slice(0, 3).map(nameOf); }
      const a = (S().resp[s.id] || {})[sid]; if (a) v.pts = a.pts;
    }
    return v;
  }

  /* ---------- điều phối ---------- */
  const VIEWS = { wheel: wheelView, race: raceView, react: reactView, reveal: revealView };
  return {
    fold, matches,
    view: (s, sid) => (VIEWS[s.type] ? VIEWS[s.type](s, sid) : {}),
    spin,
    /* Thầy cô vừa chuyển tới slide, hoặc có bạn vừa vào lớp: xếp đội sẵn để điện thoại hiện màu đội ngay. */
    arrive(s) { if (s && s.type === 'race') assignTeams(s); },
    teacher(s, op, b) {
      if (s.type === 'race') {
        if (op === 'start') { const g = assignTeams(s); if (g.phase === 'ready') { g.phase = 'go'; g.startAt = now() + COUNTDOWN; } }
        else if (op === 'stop') { const g = raceGame(s); if (g.phase === 'go') raceFinish(s, g); }
        else throw httpError(400, 'Thao tác không hợp lệ.');
      } else if (s.type === 'react') {
        if (op === 'round') reactRound(s); else if (op === 'end') reactEnd(s); else throw httpError(400, 'Thao tác không hợp lệ.');
      } else if (s.type === 'reveal') {
        if (op === 'ask') revealAsk(s, Number(b.k)); else if (op === 'open') revealOpen(s, b.k == null ? -1 : Number(b.k));
        else if (op === 'word') revealWord(s); else throw httpError(400, 'Thao tác không hợp lệ.');
      } else throw httpError(400, 'Slide này không phải trò chơi.');
    },
    student(s, sid, b) {
      if (s.type === 'race' && b.op === 'tap') return raceTap(s, sid, b.n);
      if (s.type === 'react' && b.op === 'react') return reactTap(s, sid, b.round, b.ms);
      if (s.type === 'reveal' && b.op === 'tile') return revealAnswer(s, sid, Number(b.k), clean(b.v, 80));
      if (s.type === 'reveal' && b.op === 'guess') return revealGuess(s, sid, clean(b.v, 80));
      throw httpError(400, 'Thao tác không hợp lệ.');
    },
    /* gọi vài lần mỗi giây: hết giờ lượt phản xạ, hoặc mọi bạn đang kết nối đã chạm xong → chốt lượt */
    tick(s, online) {
      if (!s || s.type !== 'react') return false;
      const g = S().game[s.id];
      if (!g || g.phase !== 'wait') return false;
      const r = g.res[g.round - 1] || {};
      // chốt sớm chỉ khi có bạn đang kết nối và tất cả các bạn đó đã chạm (mất mạng cả lớp thì chờ hết giờ lượt)
      const live = [...online].filter(id => S().students[id]);
      const waiting = live.some(id => r[id] == null);
      return now() > g.endAt || (now() > g.goAt && live.length > 0 && !waiting && Object.keys(r).length > 0) ? reactEnd(s) : false;
    },
    reset(s) { delete S().game[s.id]; delete S().wheel[s.id]; delete S().picked[s.id]; },
  };
};
module.exports.GAMES_INFO = { TEAM_NAMES, RACE_PTS, REACT_PTS, SOLVE_PTS, TILE_PTS, TAP_RATE };

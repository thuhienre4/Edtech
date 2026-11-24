/* Wi-Fi lớp phát từ laptop (Điểm phát sóng di động của Windows), bật/tắt bằng PowerShell + Windows Runtime.
 * Cùng cách làm với bản 1.x: tên và mật khẩu cố định (lưu trong cai-dat.json) để thẻ vào lớp in sẵn dùng được lâu dài.
 * Laptop phát Wi-Fi luôn có địa chỉ 192.168.137.1 trên mạng đó.
 */
'use strict';
const { execFile, spawn } = require('child_process');

const HOTSPOT_IP = '192.168.137.1';
const SCRIPT = String.raw`$ErrorActionPreference='Stop'
try{
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$m=[System.WindowsRuntimeSystemExtensions].GetMethods()
$asT=($m|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1'})[0]
$asA=($m|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and !$_.IsGenericMethod})[0]
function AwaitOp($op,$t){$k=$asT.MakeGenericMethod($t).Invoke($null,@($op));$k.Wait(-1)|Out-Null;$k.Result}
function AwaitAct($a){$k=$asA.Invoke($null,@($a));$k.Wait(-1)|Out-Null}
$NI=[Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]
$TM=[Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]
$R=[Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]
$p=$NI::GetInternetConnectionProfile()
if(-not $p){$p=$NI::GetConnectionProfiles()|?{$_.NetworkAdapter -ne $null}|Select-Object -First 1}
if(-not $p){Write-Output 'ERR:NOPROFILE';exit}
$tm=$TM::CreateFromConnectionProfile($p)
if('__MODE__' -eq 'watch'){while($true){if(-not (Get-Process -Id __PPID__ -ErrorAction SilentlyContinue)){exit};try{Write-Output ('C:'+$tm.ClientCount+':'+$tm.MaxClientCount+':'+[int]$tm.TetheringOperationalState)}catch{Write-Output 'C:ERR'};[Console]::Out.Flush();Start-Sleep -Seconds 4}}
if('__MODE__' -eq 'off'){ if($tm.TetheringOperationalState -eq 1){AwaitOp ($tm.StopTetheringAsync()) $R|Out-Null}; Write-Output 'OFF';exit}
$c=$tm.GetCurrentAccessPointConfiguration()
$b=__BAND__;$note=''
if($b -ne 0){try{if(-not $c.IsBandSupported($b)){$b=0;$note=':NOBAND'}}catch{$b=0;$note=':NOBAND'}}
$cb=0;try{$cb=[int]$c.Band}catch{}
if($c.Ssid -ne '__SSID__' -or $c.Passphrase -ne '__PASS__' -or $cb -ne $b){
  if($tm.TetheringOperationalState -eq 1){AwaitOp ($tm.StopTetheringAsync()) $R|Out-Null}
  $c.Ssid='__SSID__';$c.Passphrase='__PASS__';try{$c.Band=$b}catch{};AwaitAct ($tm.ConfigureAccessPointAsync($c))}
if($tm.TetheringOperationalState -ne 1){$r=AwaitOp ($tm.StartTetheringAsync()) $R
  if($r.Status -ne 0 -and $b -ne 0){try{$c.Band=0;AwaitAct ($tm.ConfigureAccessPointAsync($c));$r=AwaitOp ($tm.StartTetheringAsync()) $R;if($r.Status -eq 0){$note=':FALLBACK'}}catch{}}
  if($r.Status -ne 0){Write-Output ('ERR:'+$r.Status+' '+$r.AdditionalErrorMessage);exit}}
Write-Output ('OK'+$note)
}catch{Write-Output ('ERR:'+$_.Exception.Message)}`;

/* Tên và mật khẩu chỉ gồm chữ/số/gạch để không phá chuỗi PowerShell. */
const safe = (value, fallback) => (/^[A-Za-z0-9_-]{1,32}$/.test(value || '') ? value : fallback);
/* Mật khẩu Wi-Fi lớp: 10 ký tự chữ thường + số, bỏ các ký tự dễ nhầm (l, 1, o, 0, i).
 * 31^10 ≈ 8·10^14 khả năng: dò bằng card đồ hoạ mất hàng nghìn năm (8 chữ số chỉ mất vài phút).
 * Học sinh vào bằng mã QR nên mật khẩu dài không làm khó ai. */
const PASS_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const strongPass = () => Array.from({ length: 10 }, () => PASS_CHARS[require('crypto').randomInt(PASS_CHARS.length)]).join('');
const weakPass = p => String(p || '').length < 10 || /^\d+$/.test(String(p || ''));

/* Băng tần Wi-Fi lớp: số theo TetheringWiFiBand của Windows (0 tự động, 1 = 2,4 GHz, 2 = 5 GHz). */
const BANDS = { auto: 0, '2.4': 1, '5': 2 };
const bandOf = v => (Object.prototype.hasOwnProperty.call(BANDS, v) ? v : 'auto');

function script(mode, ssid, pass, band = 'auto') {
  return SCRIPT.replace(/__MODE__/g, mode).replace(/__SSID__/g, ssid).replace(/__PASS__/g, pass).replace(/__BAND__/g, String(BANDS[bandOf(band)]))
    .replace(/__PPID__/g, String(process.pid));   // chương trình tắt (kể cả bị đóng ngang) thì tiến trình đếm máy tự thoát
}

/* Ghi chú khi bật được nhưng không theo đúng băng tần thầy cô chọn. */
function bandNote(output) {
  const text = String(output || '');
  if (text.includes(':NOBAND')) return 'Card Wi-Fi không cho phát băng tần đã chọn, Wi-Fi lớp đang phát ở chế độ Tự động.';
  if (text.includes(':FALLBACK')) return 'Chưa phát được 5 GHz (thường do laptop đang vào một Wi-Fi khác ở kênh không cho phép phát). Wi-Fi lớp đã chuyển về Tự động. Cắm dây mạng cho laptop hoặc vào Wi-Fi 2,4 GHz rồi chọn lại 5 GHz.';
  return '';
}

/* Dòng "C:<số máy>:<tối đa>:<trạng thái>" từ chế độ watch. */
function parseWatch(line) {
  const m = /^C:(\d+):(\d+):(\d+)/.exec(String(line || '').trim());
  return m ? { clients: +m[1], max: +m[2], on: m[3] === '1' } : null;
}

function explain(output) {
  const text = String(output || '').trim();
  if (/^OK(:|$)/.test(text) || text === 'OFF') return null;
  if (text.includes('NOPROFILE')) return 'Laptop chưa có kết nối mạng nào nên Windows chưa cho phát Wi-Fi. Hãy cắm dây mạng hoặc vào một Wi-Fi bất kỳ (không cần Internet) rồi thử lại, hoặc dùng bộ phát Wi-Fi / điện thoại.';
  if (/\bERR:3\b/.test(text) || /wifi|wireless|adapter/i.test(text)) return 'Card Wi-Fi của laptop không hỗ trợ phát song song. Hãy bật bằng tay trong Cài đặt điểm phát sóng hoặc dùng bộ phát Wi-Fi.';
  return `Windows chưa bật được Wi-Fi lớp (${text.replace(/^ERR:/, '').slice(0, 160)}). Bấm "Mở Cài đặt điểm phát sóng" để bật bằng tay.`;
}

/* run(mode) → Promise<string output>; tách riêng để kiểm thử không cần Windows. */
function defaultRunner(ps) {
  return new Promise(resolve => {
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, timeout: 60000 },
      (err, stdout) => resolve(String(stdout || (err && err.message) || '').trim()));
  });
}

/* Số máy tối đa của Điểm phát sóng di động: Windows mặc định 8, nâng được tới 128 bằng khoá WifiMaxPeers
 * (card Wi-Fi yếu vẫn có thể giữ ít hơn). Đổi khoá cần quyền quản trị và khởi động lại dịch vụ icssvc. */
const PEERS_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\icssvc\\Settings';
const DEFAULT_PEERS = 8, WANT_PEERS = 128;   // mức cao nhất Windows chấp nhận
function parsePeers(output) {
  const m = /WifiMaxPeers\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(String(output || ''));
  return m ? Math.min(128, parseInt(m[1], 16)) || DEFAULT_PEERS : DEFAULT_PEERS;
}
const peersCommand = n => `reg add ${PEERS_KEY} /v WifiMaxPeers /t REG_DWORD /d ${Math.max(1, Math.min(128, n | 0))} /f; Stop-Service icssvc -Force -ErrorAction SilentlyContinue`;
function defaultPeersReader() {
  return new Promise(resolve => execFile('reg', ['query', PEERS_KEY, '/v', 'WifiMaxPeers'], { windowsHide: true }, (err, out) => resolve(parsePeers(err ? '' : out))));
}

/* Một tiến trình PowerShell chạy suốt lúc Wi-Fi lớp bật, cứ 4 giây báo số điện thoại đang nối (không mở mới mỗi lần). */
function defaultWatcher(ps, onLine) {
  const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let buf = '';
  child.stdout.on('data', d => { buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop(); lines.forEach(onLine); });
  child.on('error', () => {});
  return { stop: () => { try { child.kill(); } catch (e) { /* đã tắt */ } }, onExit: fn => child.on('exit', fn) };
}

function createHotspot(settings, save, onChange, runner = defaultRunner, readPeers = defaultPeersReader,
  watcher = runner === defaultRunner ? defaultWatcher : () => ({ stop() {} })) {
  const state = { busy: false, on: false, off: settings.hotspot === 'off', msg: '', note: '', ssid: '', pass: '', band: 'auto', weak: false,
    maxPeers: DEFAULT_PEERS, want: WANT_PEERS, clients: null };
  const supported = process.platform === 'win32' || runner !== defaultRunner;
  settings.hsSsid = safe(settings.hsSsid, `LopHoc-${String(1000 + Math.floor(Math.random() * 9000))}`);
  settings.hsPass = safe(settings.hsPass, strongPass());
  if (settings.hsPass.length < 8) settings.hsPass = strongPass();
  state.weak = weakPass(settings.hsPass);      // máy cài từ bản cũ (8 chữ số): không tự đổi để thẻ đã in vẫn dùng được, chỉ cảnh báo
  settings.hsBand = bandOf(settings.hsBand);
  state.ssid = settings.hsSsid; state.pass = settings.hsPass; state.band = settings.hsBand;
  save();

  /* Đếm máy đang nối Wi-Fi lớp, lấy thẳng từ Windows. */
  let watch = null, rewatch = null;
  function startWatch() {
    if (watch || !supported) return;
    const w = watch = watcher(script('watch', settings.hsSsid, settings.hsPass), line => {
      const c = parseWatch(line);
      if (!c) return;
      const max = c.max > 0 ? Math.min(128, c.max) : state.maxPeers;
      if (c.clients !== state.clients || max !== state.maxPeers) { state.clients = c.clients; state.maxPeers = max; onChange(); }
    });
    if (w.onExit) w.onExit(() => {   // tiến trình chết bất ngờ: chạy lại sau 10 giây nếu Wi-Fi lớp vẫn bật
      if (watch !== w) return;
      watch = null; clearTimeout(rewatch);
      rewatch = setTimeout(() => { if (state.on) startWatch(); }, 10000); if (rewatch.unref) rewatch.unref();
    });
  }
  function stopWatch() { clearTimeout(rewatch); if (watch) { const w = watch; watch = null; w.stop(); } if (state.clients !== null) { state.clients = null; onChange(); } }

  async function set(on) {
    if (!supported) return state;
    settings.hotspot = on ? 'auto' : 'off'; save();
    Object.assign(state, { busy: true, msg: on ? 'Đang bật Wi-Fi lớp…' : 'Đang tắt Wi-Fi lớp…' }); onChange();
    const out = await runner(script(on ? 'on' : 'off', settings.hsSsid, settings.hsPass, settings.hsBand));
    const problem = explain(out);
    Object.assign(state, { busy: false, on: on && !problem, off: !on && !problem, msg: problem || '', note: on && !problem ? bandNote(out) : '' });
    state.on ? startWatch() : stopWatch();
    onChange();
    return state;
  }
  /* Đổi băng tần: lưu lại; Wi-Fi lớp đang bật thì phát lại theo băng mới (điện thoại tự nối lại). */
  async function setBand(band) {
    settings.hsBand = state.band = bandOf(band); save(); onChange();
    return state.on ? set(true) : state;
  }
  /* Đổi mật khẩu Wi-Fi lớp (thầy cô bấm khi mật khẩu cũ yếu hoặc bị lộ). Đang phát thì phát lại với mật khẩu mới. */
  async function newPass() {
    settings.hsPass = state.pass = strongPass(); state.weak = false; save(); onChange();
    return state.on ? set(true) : state;
  }
  /* Thông tin cho màn giáo viên (null = máy không phải Windows: ẩn phần Wi-Fi lớp). */
  const view = () => (supported ? Object.assign({}, state) : null);
  async function refreshPeers() { if (supported) { state.maxPeers = await readPeers(); onChange(); } return state.maxPeers; }
  return { set, setBand, newPass, view, state, refreshPeers, stopWatch,
    start: () => { refreshPeers(); return supported && settings.hotspot !== 'off' ? set(true) : Promise.resolve(state); } };
}

module.exports = { createHotspot, script, explain, bandNote, parseWatch, parsePeers, peersCommand, strongPass, weakPass, HOTSPOT_IP, WANT_PEERS };

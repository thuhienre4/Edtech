/* Wi-Fi lớp phát từ laptop (Điểm phát sóng di động của Windows), bật/tắt bằng PowerShell + Windows Runtime.
 * Cùng cách làm với bản 1.x: tên và mật khẩu cố định (lưu trong cai-dat.json) để thẻ vào lớp in sẵn dùng được lâu dài.
 * Laptop phát Wi-Fi luôn có địa chỉ 192.168.137.1 trên mạng đó.
 */
'use strict';
const { execFile } = require('child_process');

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
if('__MODE__' -eq 'status'){ Write-Output ('STATE:'+$tm.TetheringOperationalState);exit}
if('__MODE__' -eq 'off'){ if($tm.TetheringOperationalState -eq 1){AwaitOp ($tm.StopTetheringAsync()) $R|Out-Null}; Write-Output 'OFF';exit}
$c=$tm.GetCurrentAccessPointConfiguration()
if($c.Ssid -ne '__SSID__' -or $c.Passphrase -ne '__PASS__'){
  if($tm.TetheringOperationalState -eq 1){AwaitOp ($tm.StopTetheringAsync()) $R|Out-Null}
  $c.Ssid='__SSID__';$c.Passphrase='__PASS__';AwaitAct ($tm.ConfigureAccessPointAsync($c))}
if($tm.TetheringOperationalState -ne 1){$r=AwaitOp ($tm.StartTetheringAsync()) $R; if($r.Status -ne 0){Write-Output ('ERR:'+$r.Status+' '+$r.AdditionalErrorMessage);exit}}
Write-Output 'OK'
}catch{Write-Output ('ERR:'+$_.Exception.Message)}`;

/* Tên và mật khẩu chỉ gồm chữ/số/gạch để không phá chuỗi PowerShell. */
const safe = (value, fallback) => (/^[A-Za-z0-9_-]{1,32}$/.test(value || '') ? value : fallback);

function script(mode, ssid, pass) {
  return SCRIPT.replace(/__MODE__/g, mode).replace(/__SSID__/g, ssid).replace(/__PASS__/g, pass);
}

function explain(output) {
  const text = String(output || '').trim();
  if (text === 'OK' || text === 'OFF') return null;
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

function createHotspot(settings, save, onChange, runner = defaultRunner) {
  const state = { busy: false, on: false, off: settings.hotspot === 'off', msg: '', ssid: '', pass: '' };
  const supported = process.platform === 'win32' || runner !== defaultRunner;
  settings.hsSsid = safe(settings.hsSsid, `LopHoc-${String(1000 + Math.floor(Math.random() * 9000))}`);
  settings.hsPass = safe(settings.hsPass, String(10000000 + Math.floor(Math.random() * 89999999)));
  if (settings.hsPass.length < 8) settings.hsPass = String(10000000 + Math.floor(Math.random() * 89999999));
  state.ssid = settings.hsSsid; state.pass = settings.hsPass;
  save();

  async function set(on) {
    if (!supported) return state;
    settings.hotspot = on ? '' : 'off'; save();
    Object.assign(state, { busy: true, msg: on ? 'Đang bật Wi-Fi lớp…' : 'Đang tắt Wi-Fi lớp…' }); onChange();
    const out = await runner(script(on ? 'on' : 'off', settings.hsSsid, settings.hsPass));
    const problem = explain(out);
    Object.assign(state, { busy: false, on: on && !problem, off: !on && !problem, msg: problem || '' });
    onChange();
    return state;
  }
  /* Thông tin cho màn giáo viên (null = máy không phải Windows: ẩn phần Wi-Fi lớp). */
  const view = () => (supported ? Object.assign({}, state) : null);
  return { set, view, state, start: () => (supported && settings.hotspot !== 'off' ? set(true) : Promise.resolve(state)) };
}

module.exports = { createHotspot, script, explain, HOTSPOT_IP };

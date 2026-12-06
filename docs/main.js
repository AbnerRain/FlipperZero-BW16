import {loadRelease} from './manifest.js?v=85543ecd5a3a';
import {AmebaFlasher} from './flasher.js?v=70779b6aa668';
const $ = id => document.getElementById(id);
let release, busy = false;
const supported = window.isSecureContext && 'serial' in navigator;
function log(message) { $('log').value += `[${new Date().toLocaleTimeString('zh-CN')}] ${message}\n`; }
log('网页版本：2026-12-06.7');
const flasher = new AmebaFlasher(log);
function refresh() {
    $('connect').disabled = !supported || !release || busy;
    $('connect').textContent = flasher.port ? '断开串口' : '连接串口';
    $('flash').disabled = !flasher.port || !release || busy || !$('confirm').checked;
}
$('confirm').addEventListener('change', refresh);
if (!supported) $('support').textContent = '当前环境不支持串口。请在桌面 Chrome / Edge 中通过 HTTPS 或 localhost 打开。';
try {
    release = await loadRelease();
    $('release').textContent = `${release.name} / ${release.version} · 全部镜像校验通过`;
    $('images').textContent = release.parts.map(p => `${p.role} / 0x${p.address.toString(16)} / ${p.size} 字节\n${p.sha256}`).join('\n\n');
    $('state').textContent = '准备就绪，尚未访问串口';
} catch(e) { $('release').textContent = e.message; $('state').textContent = '资源校验失败，禁止烧录'; log(e.message); }
refresh();
$('connect').addEventListener('click', async () => {
    busy = true; refresh();
    try {
        if (flasher.port) {
            await flasher.disconnect();
            $('state').textContent = '串口已断开';
        } else {
            await flasher.connect();
            log('串口已连接（115200，8N1，无流控）');
            $('state').textContent = '按住 BURN，短按 RST；松开两个按键后，再点击开始烧录。';
        }
    } catch (e) { log(e.message); $('state').textContent = e.message; }
    finally { busy = false; refresh(); }
});
$('flash').addEventListener('click', async () => {
    if (busy || !release || !flasher.port || !$('confirm').checked) return;
    busy = true; refresh(); $('confirm').disabled = true;
    $('progress').value = 0; $('percent').textContent = '0%';
    try {
        $('state').textContent = '正在确认下载模式';
        await flasher.flash(release.parts, p => { $('progress').value = p; $('percent').textContent = `${Math.floor(p)}%`; $('state').textContent = '正在写入，请保持连接'; });
        $('state').textContent = '写入及设备校验通过。请按 RST，检查启动状态。';
    } catch(e) { log(e.message); $('state').textContent = `操作未完成：${e.message}。可重新进入下载模式重试。`; }
    finally {
        try { await flasher.disconnect(); } catch(e) { log(`串口关闭失败：${e.message}`); }
        busy = false; $('confirm').disabled = false; refresh();
    }
});
$('export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([$('log').value], {type:'text/plain;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'BW16烧录日志.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
window.addEventListener('beforeunload', e => { if (busy) { e.preventDefault(); e.returnValue = ''; } });

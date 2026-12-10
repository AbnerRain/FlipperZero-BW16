import {loadRelease} from './manifest.js?v=85543ecd5a3a';
import {AmebaFlasher} from './flasher.js?v=d09514fdeefc';
const $ = id => document.getElementById(id);
let release, busy = false;
const supported = window.isSecureContext && 'serial' in navigator;
function log(message) { $('log').value += `[${new Date().toLocaleTimeString('zh-CN')}] ${message}\n`; }
log('网页版本：2026-12-10.1');
const flasher = new AmebaFlasher(log);
function refresh() {
    $('connect').disabled = !supported || busy;
    $('connect').textContent = flasher.port ? '断开串口' : '连接串口';
    $('flash').disabled = !flasher.port || !release || busy || !$('confirm').checked;
}
$('confirm').addEventListener('change', refresh);
if (!supported) $('support').textContent = '当前环境不支持串口。请在桌面 Chrome / Edge 中通过 HTTPS 或 localhost 打开。';
// 固件下载不应阻塞串口选择，烧录按钮仍须等待全部校验通过。
loadRelease().then(value => {
    release = value;
    $('release').textContent = `${release.name} / ${release.version} · 全部镜像校验通过`;
    $('images').textContent = release.parts.map(p => `${p.role} / 0x${p.address.toString(16)} / ${p.size} 字节\n${p.sha256}`).join('\n\n');
    if (!busy && !flasher.port) $('state').textContent = '准备就绪，尚未访问串口';
}).catch(e => {
    $('release').textContent = e.message;
    $('state').textContent = '资源校验失败，禁止烧录；可连接串口检查设备';
    log(e.message);
}).finally(refresh);
refresh();
if (supported) navigator.serial.addEventListener('disconnect', async event => {
    if (event.target !== flasher.port) return;
    log('设备已拔出');
    // 烧录中的断开由现有错误处理收尾，避免同时关闭同一个串口。
    if (busy) return;
    busy = true; refresh();
    try { await flasher.disconnect(); }
    catch(e) { log(`清理已拔出串口：${e.message}`); }
    finally { busy = false; $('state').textContent = '设备已拔出，可连接另一块板'; refresh(); }
});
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

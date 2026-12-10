// 根据 SDK 1.1.3 上传工具及公开参考站核对握手和换速流程。
export class AmebaFlasher {
    constructor(log = () => {}) { this.log = log; this.bytes = []; this.error = null; }
    async connect() {
        const port = await navigator.serial.requestPort();
        this.port = port;
        try { await this.openTransport(); }
        catch (error) { this.port = null; throw error; }
    }
    async openTransport(baudRate = 115200) {
        const port = this.port;
        await port.open({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
        await port.setSignals({dataTerminalReady: false, requestToSend: false});
        this.baudRate = baudRate;
        this.bytes = [];
        this.error = null;
        this.writer = port.writable.getWriter();
        this.reader = port.readable.getReader();
        this.pump = this.readLoop();
    }
    async readLoop() {
        try {
            while (true) {
                const {value, done} = await this.reader.read();
                if (done) break;
                this.bytes.push(...value);
                if (this.bytes.length > 2097152) throw new Error('接收缓冲溢出');
            }
        } catch (e) { this.error = e; }
        finally { this.error ||= new Error('串口已断开'); }
    }
    async closeTransport() {
        // USB 拔出会使取消读取失败，仍须释放锁并尝试关闭端口。
        try { await this.reader.cancel(); }
        catch (error) { this.log(`停止读取：${error.message}`); }
        await this.pump;
        this.reader.releaseLock();
        this.writer.releaseLock();
        await this.port.close();
    }
    async disconnect() {
        if (!this.port) return;
        try { await this.closeTransport(); }
        finally { this.port = null; }
    }
    async byte(timeout = 2000) {
        const end = Date.now() + timeout;
        while (!this.bytes.length) {
            if (this.error) throw this.error;
            if (Date.now() > end) throw new Error('串口读取超时');
            await new Promise(r => setTimeout(r, 5));
        }
        return this.bytes.shift();
    }
    async wait(expected, timeout = 5000, context = '协议通信') {
        const end = Date.now() + timeout;
        const received = [];
        while (Date.now() < end) {
            try {
                const value = await this.byte(Math.min(200, end - Date.now()));
                if (value === expected) return;
                if (received.length === 16) received.shift();
                received.push(value);
            }
            catch (e) { if (this.error) throw e; }
        }
        throw new Error(`${context}：等待响应 0x${expected.toString(16)} 超时（${timeout / 1000} 秒；最近接收：${received.length ? received.map(b => b.toString(16).padStart(2, '0')).join(' ') : '无数据'}）`);
    }
    async command(data, timeout = 5000, context = `命令 0x${data[0].toString(16)}`) {
        if (![0x07, 0x04].includes(data[0])) await this.wait(0x15);
        await this.writer.write(new Uint8Array(data));
        await this.wait(0x06, timeout, context);
    }
    async initializeTransfer() {
        // SDK 1.1.3 表中 115200 的索引为 13；保持同速，避免串口重开触发板级复位。
        this.log('初始化传输：115200（编码 0x0D，不切换速率）');
        await this.command([0x05, 0x0d], 5000, '115200 初始化 0x05/0x0D');
        await new Promise(resolve => setTimeout(resolve, 20));
        await this.command([0x07], 5000, '115200 确认 0x07');
        await this.wait(0x15, 5000, '初始化后同步');
    }
    async write(address, data, seq = 1, progress = () => {}) {
        for (let offset = 0; offset < data.length; offset += 1024) {
            const packet = new Uint8Array(1032).fill(255);
            packet[0] = 2; packet[1] = seq & 255; packet[2] = ~seq & 255;
            new DataView(packet.buffer).setUint32(3, address + offset, true);
            packet.set(data.subarray(offset, offset + 1024), 7);
            packet[1031] = (255 + packet.subarray(0, 1031).reduce((a,b) => a+b, 0)) & 255;
            // 与参考烧录器一致：未确认时重发同一地址、序号及内容，确认后才推进。
            for (let attempt = 1; ; attempt++) {
                await this.writer.write(packet);
                try {
                    await this.wait(0x06, 500, `写入地址 0x${(address + offset).toString(16)}`);
                    break;
                } catch (error) {
                    if (this.error || attempt === 10) throw error;
                    this.log(`重传地址 0x${(address + offset).toString(16)}（${attempt}/9）`);
                }
            }
            seq++;
            progress(Math.min(offset + 1024, data.length) / data.length);
        }
        return seq;
    }
    async verifyImage(image) {
        const cmd = new Uint8Array(7);
        cmd[0] = 0x27;
        for (let i = 0; i < 3; i++) {
            cmd[1 + i] = (image.address >>> (8 * i)) & 255;
            cmd[4 + i] = (image.data.length >>> (8 * i)) & 255;
        }
        await this.wait(0x15);
        await this.writer.write(cmd);
        await this.wait(0x27, 10000, `校验 ${image.role}`);
        let actual = 0, expected = 0;
        for (let i = 0; i < 4; i++) actual = (actual | (await this.byte() << (8 * i))) >>> 0;
        for (let i = 0; i < image.data.length; i++) expected = (expected + image.data[i] * (2 ** (8 * (i % 4)))) >>> 0;
        if (actual !== expected) throw new Error(`${image.role} 设备校验失败：期望 0x${expected.toString(16)}，收到 0x${actual.toString(16)}`);
        this.log(`${image.role} 设备校验一致`);
    }
    async flash(parts, progress) {
        const loader = parts.find(p => p.role === 'loader');
        const images = parts.filter(p => p.role !== 'loader');
        this.bytes = [];
        this.log('确认下载模式（此时不要再按 BURN/RST）');
        await this.wait(0x15, 15000);
        await this.wait(0x15, 5000, '确认下载模式');
        await this.initializeTransfer();
        this.log('加载 RAM 烧录程序…');
        await this.write(loader.address, loader.data);
        this.log('启动 RAM 烧录程序…');
        await this.command([0x04]);
        // RAM 程序仍使用 115200，无需关闭 USB 串口；等启动后丢弃旧响应。
        await new Promise(resolve => setTimeout(resolve, 20));
        this.bytes = [];
        await this.wait(0x15, 5000, 'RAM 烧录程序就绪');
        await this.wait(0x15, 5000, '确认 RAM 烧录程序就绪');
        this.log('初始化 Flash…');
        await this.command([0x26, 1, 1, 0]);
        for (let i = 0; i < images.length; i++) {
            const p = images[i];
            this.log(`擦除 ${p.path}，地址 0x${p.address.toString(16)}`);
            const total = Math.ceil(p.data.length / 4096);
            for (let sector = 0; sector < total; sector += 255) {
                const cmd = new Uint8Array(6);
                cmd[0] = 0x17;
                // 擦除协议使用 24 位 Flash 偏移，后接 16 位扇区数。
                new DataView(cmd.buffer).setUint32(1, (p.address + sector * 4096) & 0xffffff, true);
                const count = Math.min(255, total - sector);
                new DataView(cmd.buffer).setUint16(4, count, true);
                const context = `擦除 ${p.role}，地址 0x${(p.address + sector * 4096).toString(16)}，${count} 扇区`;
                this.log(`${context}（最多等待 50 秒）`);
                await this.command(cmd, 50000, context);
            }
        }
        this.log('全部擦除完成，重新初始化 Flash 数据传输…');
        await this.initializeTransfer();
        let seq = 1;
        for (let i = 0; i < images.length; i++) {
            const p = images[i];
            this.log(`写入 ${p.path}，地址 0x${p.address.toString(16)}`);
            seq = await this.write(p.address, p.data, seq, f => progress((i + f) / images.length * 95));
        }
        this.log('结束 Flash 数据传输…');
        await this.command([0x04]);
        for (let i = 0; i < images.length; i++) {
            await this.verifyImage(images[i]);
            progress(95 + (i + 1) / images.length * 5);
        }
        this.log('镜像设备校验一致（32 位累加校验）；请按 RST 启动并检查功能。');
    }
}

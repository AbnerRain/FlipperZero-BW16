export const LAYOUT = [
    ['loader', 0x82000, 1048576], ['km0', 0x8000000, 8192],
    ['km4', 0x8004000, 8192], ['app', 0x8006000, 2097152],
];
export async function loadRelease(base = new URL('./manifest.json', import.meta.url)) {
    const response = await fetch(base, {cache: 'no-store'});
    if (!response.ok) throw new Error('无法读取发布清单');
    const manifest = await response.json();
    if (manifest.chip !== 'RTL8720DN' || manifest.schema !== 1 || manifest.parts?.length !== 4) throw new Error('发布清单不匹配 BW16');
    const parts = await Promise.all(LAYOUT.map(async ([role, address, limit]) => {
        const part = manifest.parts.find(p => p.role === role);
        if (!part || part.address !== address || !Number.isInteger(part.size) || part.size < 1 || part.size > limit || !/^[a-f0-9]{64}$/.test(part.sha256) || !/^firmware\/[a-zA-Z0-9_.-]+\.bin$/.test(part.path)) throw new Error('镜像布局无效');
        const r = await fetch(new URL(part.path, base), {cache: 'no-store'});
        if (!r.ok) throw new Error(`镜像下载失败：${part.path}`);
        const data = new Uint8Array(await r.arrayBuffer());
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), b => b.toString(16).padStart(2,'0')).join('');
        if (data.length !== part.size || hash !== part.sha256) throw new Error(`镜像校验失败：${part.path}`);
        if (role === 'app' && new TextDecoder().decode(data.subarray(0,8)) !== '81958711') throw new Error('应用镜像头错误');
        return {...part, data};
    }));
    return {...manifest, parts};
}

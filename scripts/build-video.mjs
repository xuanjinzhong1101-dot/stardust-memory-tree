import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { patchMedia } from './media-patches.mjs';
import { patchStory, patchStoryRuntime } from './story-patches.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = join(ROOT, 'vendor', 'video-tree');
const ASSETS = join(ROOT, 'assets', 'video');
mkdirSync(ASSETS, { recursive: true });
const emitted = new Map();

function read(name) {
    return readFileSync(join(VENDOR, name), 'utf8');
}

function one(source, needle, replacement, label) {
    const first = source.indexOf(needle);
    if (first === -1 || source.indexOf(needle, first + needle.length) !== -1) {
        throw new Error(`Expected one ${label}`);
    }
    return source.slice(0, first) + replacement + source.slice(first + needle.length);
}

function emit(name, extension, data) {
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 12);
    const filename = `${name}.${hash}${extension}`;
    writeFileSync(join(ASSETS, filename), data);
    const publicPath = `assets/video/${filename}`;
    emitted.set(publicPath, {
        path: publicPath,
        bytes: Buffer.byteLength(data),
        sha256: createHash('sha256').update(data).digest('hex'),
    });
    return `./${publicPath}`;
}

function updateMain(code) {
    // Preserve the original particles, shaders, HDR glow and decorations.
    code = one(code, 'Math.min(4,...this.#a?', 'Math.min(2,...this.#a?', 'MSAA sample limit');
    code = one(code, 'this.#f=Math.min(devicePixelRatio,ln)',
        'this.#f=globalThis.__xmasPerformance.pixelRatio(e.width,e.height)', 'pixel budget');
    code = one(code, '#w=e=>{let t=e-this.#d;',
        '#w=e=>{if(!globalThis.__xmasPerformance.shouldRender(e)){this.#u=requestAnimationFrame(this.#w);return}if(globalThis.__xmasPerformance.consumeResize())this.#x();let t=e-this.#d;',
        'frame pacing');
    code = one(code, 'this.#T(),this.#z(),this.#u=requestAnimationFrame(this.#w)',
        'this.#T(),this.#z(),globalThis.__xmasPerformance.endFrame(e),this.#u=requestAnimationFrame(this.#w)', 'frame measurement');
    code = code.replaceAll('Math.min(t/1e3,.05)', 'Math.min(t/1e3,.1)');
    code = one(code, 'this.#G(t===`insecure`||t===`denied`||t===`missing`?$[t]:$.model)',
        'this.#G(t===`waiting`?`等待授权超时，请在浏览器地址栏允许摄像头后重试`:t===`busy`?`摄像头被占用或无法读取，请关闭占用它的程序后重试`:t===`insecure`||t===`denied`||t===`missing`?$[t]:$.model)',
        'camera error message');
    return patchStory(patchMedia(code, one), one).replace(/[ \t]+$/gm, '');
}

function updateGesture(code) {
    code = one(code, 'Hu=1e3/30', 'Hu=1e3/18', 'hand tracking cadence');
    const start = code.indexOf('async function Xu(){');
    const end = code.indexOf('function Zw()', start);
    if (start === -1 || end === -1) throw new Error('Camera acquisition function not found');
    code = code.slice(0, start) + `
async function Xu() {
    let expired = false, timer;
    const pending = navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 30 } },
        audio: false
    });
    try {
        return await Promise.race([pending, new Promise((_, reject) => {
            timer = setTimeout(() => { expired = true; reject(new Yu('waiting')); }, 15000);
        })]);
    } catch (error) {
        if (error instanceof Yu) throw error;
        const name = error?.name;
        throw new Yu(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied'
            : name === 'NotReadableError' || name === 'AbortError' ? 'busy' : 'missing');
    } finally {
        clearTimeout(timer);
        pending.then(stream => { if (expired) stream.getTracks().forEach(track => track.stop()); }, () => {});
    }
}
` + code.slice(end);
    code = one(code,
        'let n=()=>{w.terminate(),t(new Yu(`model`))};w.onerror=n,w.onmessage=({data:r})=>r.ready?e(w):n(),w.postMessage({init:a},a)',
        'let timer,n=()=>{clearTimeout(timer),w.terminate(),t(new Yu(`model`))};timer=setTimeout(n,25000),w.onerror=n,w.onmessage=({data:r})=>{if(r.ready){clearTimeout(timer);e(w)}else n()},w.postMessage({init:a},a)',
        'worker startup timeout');
    code = one(code, 'return t.srcObject=n,await t.play(),new e(t,n,r)',
        'try{t.srcObject=n;await t.play();return new e(t,n,r)}catch(error){n.getTracks().forEach(track=>track.stop());r.terminate();t.srcObject=null;throw new Yu(`busy`)}',
        'preview startup cleanup');
    return code;
}

let html = read('source.html');
let runtime = read('runtime.js');
const safeScript = (file) => {
    const text = readFileSync(join(ROOT, 'js', file), 'utf8');
    if (/<\/script/i.test(text)) throw new Error(`Unsafe inline script ${file}`);
    return text;
};
html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8"><script id="local-performance">${safeScript('video-performance.js')}</script>`);
html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8"><script>globalThis.__xmasStoryScene={opening:new URLSearchParams(location.search).get('view')==='gift',back:false,angle:0,finaleReady:false}</script>`);
const license = read('LICENSE').replaceAll('-->', '-- >');
html = html.replace('<!DOCTYPE html>', `<!DOCTYPE html><!--\nVideo renderer: Octy-10/xmas, revision deff137e8b685b7d1ee5474b39a9918697b7b837.\n${license}\n-->`);
html = one(html, '<title>Merry Christmas</title>',
    '<title>星光回忆树 · Stardust Memory Tree</title><meta name="local-tree" content="video-reference-v1">',
    'document title');
html = html.replace('</head>', `<meta property="og:type" content="website">
<meta property="og:title" content="星光回忆树 · Stardust Memory Tree">
<meta property="og:description" content="把照片、LIVE 短视频和语音，做成一份可以亲手打开的圣诞回忆。">
<meta property="og:url" content="https://xuanjinzhong1101-dot.github.io/stardust-memory-tree/">
<meta property="og:image" content="https://xuanjinzhong1101-dot.github.io/stardust-memory-tree/assets/social-preview.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"></head>`);

// Keep gifts entirely local: no unsupported share endpoint or cloud upload button.
runtime = one(runtime, 'if (!online) document.querySelector(\'[data-action="share"]\')?.remove();',
    'document.querySelector(\'[data-action="share"]\')?.remove();', 'local-only sharing');
runtime = patchStoryRuntime(runtime, one);
runtime = one(runtime, "fetch('/offline.html')",
    "fetch(new URL('offline.html', document.baseURI))", 'GitHub Pages subdirectory export');
html = html.replace(/<button\b[^>]*data-action="share"[^>]*>[\s\S]*?<\/button>/, '');
html = html.replace(/<script id="xmas-gift-runtime">[\s\S]*?<\/script>/,
    () => `<script id="xmas-gift-runtime">${runtime}</script>`);

html = html.replace(/<script type="module">([\s\S]*?)<\/script>/g, (tag, code) => {
    return code.includes('customElements.define(`xmas-tree`') ? `<script type="module">${updateMain(code)}</script>` : tag;
});

html = html.replace(/<script type="importmap">([^<]*)<\/script>/, (_, text) => {
    const map = JSON.parse(text);
    for (const [name, url] of Object.entries(map.imports)) {
        if (!name.includes('gesture')) continue;
        const code = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64').toString('utf8');
        map.imports[name] = `data:text/javascript;base64,${Buffer.from(updateGesture(code)).toString('base64')}`;
    }
    return `<script type="importmap">${JSON.stringify(map)}</script>`;
});

let localRuntime = readFileSync(join(ROOT, 'js', 'video-local.js'), 'utf8');
localRuntime = one(localRuntime, "'__LOCAL_DOWNLOAD_ICON__'",
    JSON.stringify(readFileSync(join(ROOT, 'vendor', 'lucide', 'download.svg'), 'utf8')), 'local Lucide icon');
if (/<\/script/i.test(localRuntime)) throw new Error('Local runtime must be safe to inline');
const mediaRuntime = safeScript('video-media.js');
const icons = {};
for (const name of ['images', 'image-plus', 'x', 'trash-2', 'replace', 'play', 'pause', 'volume-2', 'volume-x', 'check', 'arrow-up-right',
    'settings-2', 'eye', 'chevron-left', 'chevron-right', 'mic', 'square', 'upload', 'mail', 'arrow-up', 'arrow-down', 'corner-down-left', 'sparkles', 'video']) {
    icons[name] = readFileSync(join(ROOT, 'vendor', 'lucide', `${name}.svg`), 'utf8');
}
const albumCss = readFileSync(join(ROOT, 'css', 'video-media.css'), 'utf8');
html = html.replace('</head>', `<style id="local-album-style">${albumCss}</style></head>`);
const storyCss = readFileSync(join(ROOT, 'css', 'video-story.css'), 'utf8');
html = html.replace('</head>', `<style id="local-story-style">${storyCss}</style></head>`);
html = html.replace('</body>', `<script>globalThis.__xmasMediaIcons=${JSON.stringify(icons)}</script><script id="local-media-runtime">${mediaRuntime}</script><script id="local-tree-runtime">${localRuntime}</script><script id="local-story-runtime">${safeScript('video-story.js')}</script><script id="local-story-editor">${safeScript('video-story-editor.js')}</script></body>`);
writeFileSync(join(ROOT, 'offline.html'), html);

const lazy = {};
let site = html.replace(/<script type="text\/plain" id="(xmas-asset-\d+)">([^<]*)<\/script>/g, (_, id, data) => {
    lazy[id] = emit(id, '.lzma', Buffer.from(data, 'base64'));
    return '';
});
if (Object.keys(lazy).length !== 3) throw new Error('Expected three lazy hand-tracking assets');
site = site.replace(/globalThis\.__xmasRaw=[^<]*?(?=<\/script>)/, () =>
    `const __xmasLazy=${JSON.stringify(lazy)};globalThis.__xmasRaw=ids=>Promise.all(ids.map(async id=>{const r=await fetch(__xmasLazy[id]);if(!r.ok)throw new Error("本地手势资源读取失败 "+r.status);return r.arrayBuffer()}));`);
site = site.replace(/url\(data:font\/(woff2|woff);base64,([A-Za-z0-9+/=]+)\)/g,
    (_, format, data) => `url(${emit('font', `.${format}`, Buffer.from(data, 'base64'))})`);
site = site.replace(/<script type="importmap">([^<]*)<\/script>/, (_, text) => {
    const map = JSON.parse(text);
    for (const [name, url] of Object.entries(map.imports)) {
        const code = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
        map.imports[name] = emit(name.includes('gesture') ? 'gesture' : 'gl', '.js', code);
    }
    return `<script type="importmap">${JSON.stringify(map)}</script>`;
});
site = site.replace('<meta charset="utf-8">', `<meta charset="utf-8"><script>if(location.protocol==="file:")location.replace(new URL("offline.html"+location.search+location.hash,document.baseURI).href)</script>`);
if (/data:font\/|id="xmas-asset-|data:text\/javascript/.test(site)) throw new Error('Large resources were not split');
writeFileSync(join(ROOT, 'index.html'), site);
writeFileSync(join(ROOT, 'assets', 'video-manifest.json'), JSON.stringify({
    format: 'stardust-assets-v1',
    files: [...emitted.values()].sort((a, b) => a.path.localeCompare(b.path)),
}, null, 2) + '\n');
console.log(`Built video reference: ${(Buffer.byteLength(site) / 1024).toFixed(0)} KB HTTP, ${(Buffer.byteLength(html) / 1048576).toFixed(1)} MB standalone.`);

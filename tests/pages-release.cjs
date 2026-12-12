const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'dist', 'pages');
const PREFIX = '/stardust-pages-test/';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff',
    '.wasm': 'application/wasm', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

(async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(SITE, 'site-manifest.json'), 'utf8'));
    assert.equal(manifest.format, 'stardust-pages-v1');
    assert.ok(manifest.files.every(({ path }) => !/^(?:images|\.git|vendor|scripts|tests|\.local-server)\//.test(path)));
    const server = http.createServer(async (request, response) => {
        try {
            const pathname = decodeURIComponent(new URL(request.url, 'http://local.test').pathname);
            if (!pathname.startsWith(PREFIX)) throw new Error('Not a project Pages URL');
            const relative = pathname.slice(PREFIX.length) || 'index.html';
            const file = path.resolve(SITE, relative);
            if (!file.startsWith(SITE + path.sep)) throw new Error('Path outside site');
            const bytes = await fs.readFile(file);
            response.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
            response.end(bytes);
        } catch {
            response.writeHead(404);
            response.end('Not found');
        }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        const url = `http://127.0.0.1:${server.address().port}${PREFIX}`;
        browser = await chromium.launch({
            executablePath: process.env.BROWSER_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
            headless: true,
            args: ['--use-fake-device-for-media-stream'],
        });
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['camera'], acceptDownloads: true });
        const page = await context.newPage();
        const errors = [];
        const localRequests = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('response', (response) => {
            if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(`${response.status()} ${response.url()}`);
        });
        page.on('request', (request) => {
            if (request.url().startsWith('http:')) localRequests.push(request.url());
        });
        await page.goto(url, { waitUntil: 'load' });
        await page.locator('xmas-tree[data-ready]').waitFor({ timeout: 25000 });
        await page.evaluate(() => __xmasStory.ready);
        await page.keyboard.press('Escape');
        const encoded = await page.evaluate(() => new Promise((resolve) =>
            __xmasPerformance.capture((canvas) => resolve(canvas.toDataURL('image/png').split(',')[1]))));
        const imageStats = await sharp(Buffer.from(encoded, 'base64')).stats();
        assert.ok(imageStats.channels.some((channel) => channel.stdev > 10), 'The Pages canvas is blank');

        const fixture = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#b36e92' } }).png().toBuffer();
        await page.locator('[data-upload-input]').setInputFiles({
            name: 'pages-test.png', mimeType: 'image/png', buffer: fixture,
        });
        await page.locator('[data-toast]').filter({ hasText: '已添加 1 项' }).waitFor();
        await page.getByRole('button', { name: '更多', exact: true }).click();
        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: '分享文件', exact: true }).click();
        const gift = await download;
        const html = await fs.readFile(await gift.path(), 'utf8');
        const payload = JSON.parse(html.match(/<script type="application\/json" id="xmas-gift">([^<]*)<\/script>/)[1]);
        assert.equal(payload.items.length, 1);
        assert.ok(localRequests.some((request) => request.includes(`${PREFIX}offline.html`)));
        await page.getByRole('button', { name: '手势', exact: true }).click();
        await page.locator('xmas-tree[data-hand="on"]').waitFor({ timeout: 40000 });
        await page.getByRole('button', { name: '手势', exact: true }).click();
        assert.ok(localRequests.filter((request) => !request.endsWith('/favicon.ico')).every((request) => new URL(request).pathname.startsWith(PREFIX)));
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({
            prefix: PREFIX,
            websiteFiles: manifest.files.length,
            canvas: 'nonblank',
            giftExport: 'contains selected fixture at project subpath',
            gesture: 'local model initialized and released',
            errors,
        }, null, 2));
    } finally {
        if (browser) await browser.close();
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
})().catch((error) => { console.error(error); process.exitCode = 1; });

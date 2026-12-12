const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const OUT = path.join(process.env.TEMP || '/tmp', 'codex-live-album');
const URL = process.env.TREE_URL || 'http://127.0.0.1:8000/';

(async () => {
    const buffer = await fs.readFile(path.join(OUT, 'live-fixture.mp4'));
    const browser = await chromium.launch({
        executablePath: process.env.BROWSER_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless: true,
    });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.addInitScript(() => {
            window.testVideos = [];
            const create = document.createElement.bind(document);
            document.createElement = (name, options) => {
                const value = create(name, options);
                if (name === 'video') window.testVideos.push(value);
                return value;
            };
        });
        await page.goto(URL);
        await page.locator('xmas-tree[data-ready]').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: '回忆相册', exact: true }).click();
        await page.getByLabel('添加照片或短视频', { exact: true }).setInputFiles(
            Array.from({ length: 6 }, (_, i) => ({ name: `clip-${i + 1}.mp4`, mimeType: 'video/mp4', buffer })),
        );
        await page.getByText('已添加 6 项', { exact: true }).waitFor({ timeout: 30000 });
        await page.waitForFunction(() => document.querySelector('.media-album').getAttribute('aria-busy') === 'false');
        assert.equal(await page.locator('.media-tile').count(), 6);
        await page.getByRole('button', { name: '关闭相册', exact: true }).click();
        const activeCount = () => page.evaluate(() => window.testVideos.filter((v) => !v.paused && v.readyState >= 2).length);
        assert.equal(await activeCount(), 0, 'Hanging videos should all be paused');
        await page.getByRole('button', { name: '回忆相册', exact: true }).click();
        await page.getByRole('button', { name: '查看 clip-3.mp4', exact: true }).click();
        await page.getByRole('button', { name: '拿到眼前', exact: true }).click();
        await page.locator('xmas-tree[data-focus="video"]').waitFor();
        await page.waitForFunction(() => window.testVideos.some((v) => !v.isConnected && !v.paused && v.currentTime > 0.25));
        assert.equal(await activeCount(), 1);
        const performance = await page.evaluate(async () => {
            const stats = __xmasPerformance.stats;
            const start = stats.frames;
            const time = performance.now();
            await new Promise((resolve) => setTimeout(resolve, 2200));
            return { fps: (stats.frames - start) / ((performance.now() - time) / 1000),
                cpuFrameMs: stats.cpuFrameMs, scale: stats.scale,
                hangingDecoders: window.testVideos.filter((v) => !v.isConnected && v.readyState >= 2).length,
                activeDecoders: window.testVideos.filter((v) => !v.paused && v.readyState >= 2).length };
        });
        assert.ok(performance.fps >= 45 && performance.fps <= 63, JSON.stringify(performance));
        await page.getByRole('button', { name: '放回', exact: true }).click();
        assert.equal(await activeCount(), 0);

        await page.getByRole('button', { name: '回忆相册', exact: true }).click();
        await page.getByRole('button', { name: '查看 clip-1.mp4', exact: true }).click();
        const caption = page.locator('.media-album').getByLabel('照片下面的字', { exact: true });
        const oldCaption = await caption.inputValue();
        await page.evaluate(() => {
            const persist = __xmasMedia.persist;
            __xmasMedia.persist = async () => {
                __xmasMedia.persist = persist;
                throw new DOMException('simulated quota failure', 'QuotaExceededError');
            };
        });
        await caption.fill('不得保存的测试文字');
        await page.getByRole('button', { name: '保存文字', exact: true }).click();
        await page.getByText('本机存储空间不足，原来的内容未更改', { exact: true }).waitFor();
        await page.getByRole('button', { name: '查看 clip-2.mp4', exact: true }).click();
        await page.getByRole('button', { name: '查看 clip-1.mp4', exact: true }).click();
        assert.equal(await caption.inputValue(), oldCaption);
        assert.deepEqual(errors, []);
        await fs.writeFile(path.join(OUT, 'live-performance.json'), JSON.stringify(performance, null, 2));
        console.log(JSON.stringify(performance, null, 2));
    } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });

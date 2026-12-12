const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const URL = process.env.TREE_URL || 'http://127.0.0.1:8000/';
const OUT = path.join(process.env.TEMP || '/tmp', 'codex-video-tree-verified');
const report = {};

async function boot(page, url, label) {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
        if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) {
            errors.push(`${response.status()} ${response.url()}`);
        }
    });
    const start = Date.now();
    await page.goto(url, { waitUntil: 'load' });
    await page.locator('xmas-tree[data-ready]').waitFor({ timeout: 25000 });
    report[label] = { startupMs: Date.now() - start };
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('xmas-tree').hasAttribute('data-opening'));
    assert.equal(await page.locator('[data-action="share"]').count(), 0);
    return errors;
}

async function pixels(page, file) {
    const dataUrl = await page.evaluate(() => new Promise((resolve) =>
        __xmasPerformance.capture((canvas) => resolve(canvas.toDataURL('image/png')))));
    const png = Buffer.from(dataUrl.split(',')[1], 'base64');
    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let bright = 0, color = 0;
    for (let i = 0; i < data.length; i += 3) {
        const max = Math.max(data[i], data[i + 1], data[i + 2]);
        if (max > 100) bright++;
        if (max > 40 && max - Math.min(data[i], data[i + 1], data[i + 2]) > 25) color++;
    }
    assert.ok(bright > info.width * info.height * 0.005, `${file}: blank or dim`);
    assert.ok(color > 1000, `${file}: color missing`);
    await page.screenshot({ path: path.join(OUT, file) });
    return { width: info.width, height: info.height, bright, color };
}

async function main() {
    await fs.mkdir(OUT, { recursive: true });
    const browser = await chromium.launch({
        executablePath: process.env.BROWSER_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless: true,
        args: ['--use-fake-device-for-media-stream',
            ...(process.env.TREE_SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
    });
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
        const page = await context.newPage();
        const errors = await boot(page, URL, 'desktop');
        await page.waitForTimeout(3200);
        report.desktop.tree = await pixels(page, 'tree-desktop.png');
        report.desktop.performance = await page.evaluate(async () => {
            const canvas = document.querySelector('[data-tree-canvas]');
            const gl = canvas.getContext('webgl2');
            const debug = gl.getExtension('WEBGL_debug_renderer_info');
            const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
            const intervals = await new Promise((resolve) => {
                let last;
                const samples = [];
                const original = __xmasPerformance.endFrame;
                __xmasPerformance.endFrame = (time) => {
                    original(time);
                    if (last) samples.push(time - last);
                    last = time;
                };
                setTimeout(() => { __xmasPerformance.endFrame = original; resolve(samples); }, 1800);
            });
            intervals.sort((a, b) => a - b);
            return { renderer, frames: intervals.length, medianMs: intervals[Math.floor(intervals.length / 2)] };
        });
        const before = await page.locator('[data-tree-canvas]').screenshot();
        await page.waitForTimeout(250);
        const after = await page.locator('[data-tree-canvas]').screenshot();
        assert.notDeepEqual(before, after, 'Tree is frozen');
        await page.getByRole('button', { name: '散开', exact: true }).click();
        await page.locator('xmas-tree[data-mode="galaxy"]').waitFor();
        await page.waitForTimeout(1600);
        report.desktop.galaxy = await pixels(page, 'galaxy-desktop.png');

        const photo = await sharp({ create: { width: 1400, height: 1050, channels: 3, background: '#06ee41' } }).png().toBuffer();
        await page.locator('[data-upload-input]').setInputFiles({ name: 'local-test.png', mimeType: 'image/png', buffer: photo });
        await page.locator('[data-toast]').filter({ hasText: '已添加 1 项' }).waitFor();
        const saved = await page.evaluate(() => new Promise((resolve, reject) => {
            const request = indexedDB.open('xmas-tree', 2);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                const read = db.transaction('photos', 'readonly').objectStore('photos').getAll();
                read.onsuccess = () => { db.close(); resolve(read.result.map(({ id, kind, blob }) => ({ id, kind, size: blob.size }))); };
                read.onerror = () => reject(read.error);
            };
        }));
        assert.equal(saved.length, 1);
        report.persistence = saved;

        await page.waitForTimeout(1000);
        const photoPoint = await page.evaluate(async () => {
            const canvas = document.querySelector('[data-tree-canvas]');
            const dataUrl = await new Promise((resolve) => __xmasPerformance.capture(() => resolve(canvas.toDataURL())));
            const image = new Image();
            image.src = dataUrl;
            await image.decode();
            const copy = document.createElement('canvas');
            copy.width = image.width;
            copy.height = image.height;
            const context = copy.getContext('2d');
            context.drawImage(image, 0, 0);
            const { data } = context.getImageData(0, 0, copy.width, copy.height);
            let count = 0, sumX = 0, sumY = 0;
            for (let y = 0; y < copy.height; y++) for (let x = 0; x < copy.width; x++) {
                const i = (y * copy.width + x) * 4;
                if (data[i + 1] > 100 && data[i + 1] > data[i] * 1.7 && data[i + 1] > data[i + 2] * 1.5) {
                    count++;
                    sumX += x;
                    sumY += y;
                }
            }
            const box = canvas.getBoundingClientRect();
            return count ? { x: box.left + sumX / count / copy.width * box.width,
                y: box.top + sumY / count / copy.height * box.height } : null;
        });
        assert.ok(photoPoint, 'Uploaded photo is not visible');
        await page.mouse.click(photoPoint.x, photoPoint.y);
        await page.locator('xmas-tree[data-focus="photo"]').waitFor();
        await page.waitForTimeout(700);
        report.desktop.focus = await pixels(page, 'focus-desktop.png');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('xmas-tree').getAttribute('data-focus'), null);

        await page.getByRole('button', { name: '更多', exact: true }).click();
        await page.getByRole('button', { name: '主题', exact: true }).click();
        await page.getByRole('button', { name: '星梦', exact: true }).click();
        await page.getByRole('button', { name: '完成', exact: true }).click();
        await page.locator('xmas-tree[data-theme="dream"]').waitFor();
        await page.keyboard.press('t');
        await page.locator('xmas-tree[data-mode="tree"]').waitFor();
        await page.waitForTimeout(2000);
        report.desktop.dream = await pixels(page, 'dream-desktop.png');

        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: '保存图片', exact: true }).click();
        const image = await download;
        const downloadPath = path.join(OUT, image.suggestedFilename());
        await image.saveAs(downloadPath);
        const metadata = await sharp(downloadPath).stats();
        assert.ok(metadata.channels.some((channel) => channel.stdev > 5), 'Saved screenshot is blank');
        await page.getByRole('button', { name: '更多', exact: true }).click();
        const exported = page.waitForEvent('download');
        await page.getByRole('button', { name: '分享文件', exact: true }).click();
        const gift = await exported;
        const giftPath = path.join(OUT, 'test-gift.html');
        await gift.saveAs(giftPath);
        assert.ok((await fs.stat(giftPath)).size > 12000000);
        assert.deepEqual(errors, []);
        await context.close();

        const offline = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const filePage = await offline.newPage();
        const fileErrors = await boot(filePage, pathToFileURL(path.join(ROOT, 'index.html')).href, 'offline');
        assert.ok(filePage.url().includes('/offline.html'));
        await filePage.waitForTimeout(2000);
        report.offline.tree = await pixels(filePage, 'tree-offline.png');
        assert.deepEqual(fileErrors, []);
        await offline.close();

        const mobile = await browser.newContext({
            viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
        });
        const mobilePage = await mobile.newPage();
        const mobileErrors = await boot(mobilePage, URL, 'mobile');
        await mobilePage.waitForTimeout(2200);
        report.mobile.tree = await pixels(mobilePage, 'tree-mobile.png');
        const bounds = await mobilePage.getByRole('button', { name: '保存图片', exact: true }).boundingBox();
        assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
        assert.deepEqual(mobileErrors, []);
        await mobile.close();

        const cameras = await browser.newContext({ permissions: ['camera'], viewport: { width: 900, height: 700 } });
        const cameraPage = await cameras.newPage();
        await boot(cameraPage, URL, 'camera');
        await cameraPage.getByRole('button', { name: '手势', exact: true }).click();
        await cameraPage.locator('xmas-tree[data-hand="on"]').waitFor({ timeout: 40000 });
        await cameraPage.waitForFunction(() => document.querySelector('[data-hand-video]').currentTime > 0.5);
        await cameraPage.getByRole('button', { name: '手势', exact: true }).click();
        assert.equal(await cameraPage.locator('xmas-tree').getAttribute('data-hand'), null);
        assert.equal(await cameraPage.locator('[data-hand-video]').evaluate((video) => video.srcObject), null);
        report.camera.fakeDevice = 'worker initialized, video advanced, camera released';
        await cameras.close();
        await fs.writeFile(path.join(OUT, 'verification.json'), JSON.stringify(report, null, 2));
        console.log(JSON.stringify(report, null, 2));
    } finally {
        await browser.close();
    }
}

main().catch((error) => {
    console.error(error);
    console.error(JSON.stringify(report, null, 2));
    process.exitCode = 1;
});

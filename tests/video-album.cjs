const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const URL = process.env.TREE_URL || 'http://127.0.0.1:8000/';
const OUT = path.join(process.env.TEMP || '/tmp', 'codex-live-album');
const report = {};

function instrument() {
    window.testVideos = [];
    const original = document.createElement.bind(document);
    document.createElement = (name, options) => {
        const element = original(name, options);
        if (String(name).toLowerCase() === 'video') window.testVideos.push(element);
        return element;
    };
}
async function data(page) {
    return page.evaluate(() => new Promise((resolve, reject) => {
        const req = indexedDB.open('xmas-tree', 2);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
            const db = req.result;
            const read = db.transaction('photos', 'readonly').objectStore('photos').getAll();
            read.onsuccess = () => {
                db.close();
                resolve(read.result.map(({ id, name, caption, kind, width, height, duration, blob, poster }) =>
                    ({ id, name, caption, kind, width, height, duration, bytes: blob.size, poster: poster?.size })));
            };
        };
    }));
}
async function open(page, source = URL) {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(instrument);
    await page.goto(source, { waitUntil: 'load' });
    await page.locator('xmas-tree[data-ready]').waitFor({ timeout: 25000 });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '回忆相册', exact: true }).click();
    await page.locator('.media-album[open]').waitFor();
    await page.waitForFunction(() => document.querySelector('xmas-tree').dataset.mediaPaused === 'true');
    return errors;
}
async function choose(page, name) {
    await page.getByRole('button', { name: `查看 ${name}`, exact: true }).click();
    await page.waitForFunction((name) => document.querySelector('#media-name').textContent === name, name);
}
async function importFiles(page, files, message) {
    await page.getByLabel('添加照片或短视频', { exact: true }).setInputFiles(files);
    await page.getByText(message, { exact: true }).waitFor({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelector('.media-album').getAttribute('aria-busy') !== 'true');
}
async function playing(page) {
    return page.evaluate(() => window.testVideos.filter((v) => v.readyState >= 2 && !v.paused && !v.ended)
        .map((v) => ({ src: v.currentSrc, time: v.currentTime, muted: v.muted, loop: v.loop, connected: v.isConnected })));
}
async function bootBrowser() {
    return chromium.launch({
        executablePath: process.env.BROWSER_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless: true,
    });
}

(async () => {
    await fs.mkdir(OUT, { recursive: true });
    const video = path.join(OUT, 'live-fixture.mp4');
    await fs.stat(video);
    const blue = await sharp({ create: { width: 2200, height: 1600, channels: 3, background: '#348bd3' } }).png().toBuffer();
    const rose = await sharp({ create: { width: 1500, height: 2000, channels: 3, background: '#c4688f' } }).png().toBuffer();
    const image = { name: 'winter-photo.png', mimeType: 'image/png', buffer: blue };
    const second = { name: 'memory-photo.png', mimeType: 'image/png', buffer: rose };
    const browser = await bootBrowser();
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();
        const errors = await open(page);
        assert.equal(await page.locator('#media-count').innerText(), '0 / 24 项');
        await importFiles(page, [image, { name: 'live-fixture.mp4', mimeType: 'video/mp4', buffer: await fs.readFile(video) }],
            '已添加 2 项');
        const initial = await data(page);
        assert.equal(initial.length, 2);
        assert.ok(initial.every((item) => item.poster > 100));
        assert.ok(initial.find((item) => item.kind === 'video').duration >= 2.9);
        assert.ok(Math.max(initial[0].width, initial[0].height) <= 1600);
        await choose(page, 'live-fixture.mp4');
        await page.waitForFunction(() => document.querySelector('.media-preview video')?.currentTime > 0.2);
        assert.equal((await playing(page)).length, 1, 'Only selected preview should play');
        await page.screenshot({ path: path.join(OUT, 'album-desktop.png') });

        await page.locator('.media-album').getByLabel('照片下面的字', { exact: true }).fill('冬日 Live 回忆');
        await page.getByRole('button', { name: '保存文字', exact: true }).click();
        await page.getByText('文字已保存', { exact: true }).waitFor();
        const originalVideo = (await data(page)).find((item) => item.kind === 'video');
        assert.equal(originalVideo.caption, '冬日 Live 回忆');
        await page.getByRole('button', { name: '拿到眼前', exact: true }).click();
        await page.locator('xmas-tree[data-focus="video"]').waitFor();
        await page.waitForFunction(() => window.testVideos.some((v) => !v.isConnected && !v.paused && v.currentTime > 0.3));
        let active = await playing(page);
        assert.equal(active.length, 1);
        assert.equal(active[0].muted, true, 'Gesture autoplay must be muted by default');
        assert.equal(active[0].loop, true);
        await page.screenshot({ path: path.join(OUT, 'held-live-video.png') });
        await page.getByRole('button', { name: '暂停视频', exact: true }).click();
        assert.equal((await playing(page)).length, 0);
        await page.getByRole('button', { name: '播放视频', exact: true }).click();
        await page.getByRole('button', { name: '打开视频声音', exact: true }).click();
        await page.getByRole('button', { name: '静音视频', exact: true }).waitFor();
        await page.getByRole('button', { name: '放回', exact: true }).click();
        assert.equal((await playing(page)).length, 0, 'Putting back must stop every decoder');

        await page.getByRole('button', { name: '回忆相册', exact: true }).click();
        await choose(page, 'winter-photo.png');
        await page.getByLabel('替换照片或短视频', { exact: true }).setInputFiles({
            name: 'bad.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video'),
        });
        await page.getByText(/浏览器无法播放此视频/).waitFor();
        assert.equal((await data(page)).find((x) => x.kind === 'photo').name, 'winter-photo.png');
        await page.getByLabel('替换照片或短视频', { exact: true }).setInputFiles(second);
        await page.getByText('已替换，文字和位置已保留', { exact: true }).waitFor();
        await page.waitForFunction(() => document.querySelector('.media-album').getAttribute('aria-busy') === 'false');
        const replaced = (await data(page)).find((item) => item.kind === 'photo');
        assert.equal(replaced.id, initial.find((item) => item.kind === 'photo').id);
        assert.equal(replaced.name, 'memory-photo.png');
        await importFiles(page, [image], '已添加 1 项');
        assert.equal((await data(page)).length, 3);
        await choose(page, 'winter-photo.png');
        page.once('dialog', (dialog) => dialog.dismiss());
        await page.getByRole('button', { name: '删除', exact: true }).click();
        assert.equal((await data(page)).length, 3, 'Cancelled deletion changed storage');
        page.once('dialog', (dialog) => dialog.accept());
        await page.getByRole('button', { name: '删除', exact: true }).click();
        await page.getByText('已删除', { exact: true }).waitFor();
        assert.equal((await data(page)).length, 2);
        await page.getByRole('tab', { name: 'LIVE 视频', exact: true }).click();
        assert.equal(await page.locator('.media-tile').count(), 1);
        await page.getByRole('tab', { name: '照片', exact: true }).click();
        assert.equal(await page.locator('.media-tile').count(), 1);

        await page.reload();
        await page.locator('xmas-tree[data-ready]').waitFor();
        await page.keyboard.press('Escape');
        assert.equal((await data(page)).length, 2);
        await page.waitForTimeout(1000);
        assert.equal((await playing(page)).length, 0, 'Restoring the tree must not autoplay videos');
        await page.getByRole('button', { name: '回忆相册', exact: true }).click();
        await choose(page, 'live-fixture.mp4');
        assert.equal(await page.locator('.media-album').getByLabel('照片下面的字', { exact: true }).inputValue(), '冬日 Live 回忆');
        await page.getByRole('tab', { name: '全部', exact: true }).click();
        await choose(page, 'memory-photo.png');
        await page.getByLabel('替换照片或短视频', { exact: true }).setInputFiles({
            name: 'converted-live.mp4', mimeType: 'video/mp4', buffer: await fs.readFile(video),
        });
        await page.getByText('已替换，文字和位置已保留', { exact: true }).waitFor();
        await page.waitForFunction(() => document.querySelector('.media-album').getAttribute('aria-busy') === 'false');
        const converted = (await data(page)).find((item) => item.id === replaced.id);
        assert.equal(converted.kind, 'video');
        assert.equal(converted.caption, replaced.caption);
        await page.getByRole('button', { name: '拿到眼前', exact: true }).click();
        await page.locator('xmas-tree[data-focus="video"]').waitFor();
        await page.waitForFunction(() => window.testVideos.some((v) => !v.isConnected && !v.paused && v.currentTime > 0.2));
        assert.equal((await playing(page)).length, 1);
        await page.getByRole('button', { name: '放回', exact: true }).click();
        assert.equal((await playing(page)).length, 0);
        await page.getByRole('button', { name: '回忆相册', exact: true }).click();
        await page.getByLabel('替换照片或短视频', { exact: true }).setInputFiles(second);
        await page.getByText('已替换，文字和位置已保留', { exact: true }).waitFor();
        await page.waitForFunction(() => document.querySelector('.media-album').getAttribute('aria-busy') === 'false');
        assert.equal((await data(page)).find((item) => item.id === replaced.id).kind, 'photo');
        assert.deepEqual(errors, []);
        report.desktop = { operations: 'add, preview, caption, replace, invalid replacement rollback, delete/cancel, filter, reload', live: 'autoplay muted, loop, pause, resume, audio opt-in and release pause', items: await data(page) };
        await context.close();

        const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        const phone = await mobile.newPage();
        const mobileErrors = await open(phone);
        await importFiles(phone, [image, { name: 'live-fixture.mp4', mimeType: 'video/mp4', buffer: await fs.readFile(video) }], '已添加 2 项');
        await choose(phone, 'live-fixture.mp4');
        await phone.waitForFunction(() => document.querySelector('.media-preview video')?.currentTime > 0.3);
        await phone.screenshot({ path: path.join(OUT, 'album-mobile.png') });
        const fit = await phone.evaluate(() => {
            const d = document.querySelector('.media-album');
            const box = d.getBoundingClientRect();
            return box.left >= 0 && box.right <= innerWidth && d.scrollWidth <= d.clientWidth;
        });
        assert.equal(fit, true);
        assert.deepEqual(mobileErrors, []);
        report.mobile = '390 px album, previews and form fit';
        await mobile.close();

        const offline = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const filePage = await offline.newPage();
        const offlineErrors = await open(filePage, pathToFileURL(path.join(ROOT, 'index.html')).href);
        await importFiles(filePage, [image, { name: 'live-fixture.mp4', mimeType: 'video/mp4', buffer: await fs.readFile(video) }], '已添加 2 项');
        await choose(filePage, 'live-fixture.mp4');
        await filePage.getByRole('button', { name: '拿到眼前', exact: true }).click();
        await filePage.locator('xmas-tree[data-focus="video"]').waitFor();
        await filePage.waitForFunction(() => window.testVideos.some((v) => !v.isConnected && !v.paused && v.currentTime > 0.2));
        assert.deepEqual(offlineErrors, []);
        report.offline = 'album and Live playback work without HTTP';
        await offline.close();
        await fs.writeFile(path.join(OUT, 'album-verification.json'), JSON.stringify(report, null, 2));
        console.log(JSON.stringify(report, null, 2));
    } finally { await browser.close(); }
})().catch((error) => {
    console.error(error);
    console.error(JSON.stringify(report, null, 2));
    process.exitCode = 1;
});

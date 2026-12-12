const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const sharp = require('sharp');

const URL = process.env.TREE_URL || 'http://127.0.0.1:8000/';
const OUT = path.join(process.env.TEMP || '/tmp', 'codex-story');
const report = {};

async function boot(page, url = URL) {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
        window.fixtureAudios = [];
        window.fixtureTracks = [];
        const Audio = window.Audio;
        window.Audio = function (...args) {
            const audio = new Audio(...args);
            window.fixtureAudios.push(audio);
            return audio;
        };
        const original = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices);
        if (original) navigator.mediaDevices.getUserMedia = async (options) => {
            const stream = await original(options);
            if (options.audio) window.fixtureTracks.push(...stream.getTracks());
            return stream;
        };
        const names = new WeakMap();
        const getUniform = WebGL2RenderingContext.prototype.getUniformLocation;
        WebGL2RenderingContext.prototype.getUniformLocation = function (program, name) {
            const location = getUniform.call(this, program, name);
            if (location && name === 'uStar') names.set(location, true);
            return location;
        };
        const uniform = WebGL2RenderingContext.prototype.uniform2fv;
        WebGL2RenderingContext.prototype.uniform2fv = function (location, value, ...rest) {
            if (names.has(location)) window.projectedTopStar = [...value];
            return uniform.call(this, location, value, ...rest);
        };
    });
    await page.goto(url, { waitUntil: 'load' });
    await page.locator('xmas-tree[data-ready]').waitFor({ timeout: 25000 });
    await page.evaluate(() => __xmasStory.ready);
    return errors;
}

async function select(page, name) {
    await page.getByRole('button', { name: `查看 ${name}`, exact: true }).click();
    await page.waitForFunction((name) => document.querySelector('#media-name').textContent === name, name);
}
async function annotate(page, chapter, order, text, audio) {
    await page.getByLabel('所属章节', { exact: true }).selectOption({ label: chapter });
    await page.getByLabel('组内顺序', { exact: true }).fill(String(order));
    await page.getByLabel('写在背面的话', { exact: true }).fill(text);
    if (audio) {
        await page.getByLabel('上传卡片语音', { exact: true }).setInputFiles(audio);
        await page.getByText('语音已就绪', { exact: true }).waitFor();
    }
    await page.getByRole('button', { name: '保存回忆', exact: true }).click();
    await page.getByText('回忆已保存', { exact: true }).waitFor();
}
async function waitViewed(page, groups) {
    await page.waitForFunction((groups) => document.querySelector('.story-progress')?.textContent.startsWith(`${groups} /`), groups);
}

(async () => {
    await fs.mkdir(OUT, { recursive: true });
    const clip = path.join(process.env.TEMP || '/tmp', 'codex-live-album/live-fixture.mp4');
    const wav = path.join(OUT, 'voice-fixture.wav');
    const image = await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#b7738b' } }).png().toBuffer();
    const second = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#497f99' } }).png().toBuffer();
    const browser = await chromium.launch({
        executablePath: process.env.BROWSER_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless: true,
        args: ['--use-fake-device-for-media-stream'],
    });
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['microphone'], acceptDownloads: true });
        const page = await context.newPage();
        const errors = await boot(page);
        await page.getByRole('button', { name: '礼物设置', exact: true }).click();
        await page.getByLabel('对方的名字', { exact: true }).fill('小雨');
        await page.getByLabel('礼物标题', { exact: true }).fill('给小雨的圣诞回忆');
        await page.getByLabel('开场的一句话', { exact: true }).fill('把一起走过的日子，轻轻留在这里。');
        for (const [index, name] of ['第一次见面', '平凡的日子'].entries()) {
            await page.getByRole('button', { name: '添加章节', exact: true }).click();
            await page.getByLabel(`第 ${index + 1} 组名称`, { exact: true }).fill(name);
        }
        await page.getByLabel('标题', { exact: true }).fill('最后，想对你说');
        await page.getByLabel('最后的一封信', { exact: true }).fill('这张拍得不清楚，但那天我记得特别清楚。\n愿每个普通的日子都值得记住。');
        await page.getByLabel('上传压轴视频', { exact: true }).setInputFiles(clip);
        await page.getByText('视频已就绪', { exact: true }).waitFor();
        await page.screenshot({ path: path.join(OUT, 'settings.png') });
        await page.getByRole('button', { name: '保存并预览', exact: true }).click();
        await page.getByRole('region', { name: '专属开场', exact: true }).waitFor();
        await page.waitForFunction(() => document.querySelector('xmas-tree').dataset.mediaPaused === 'false');
        await page.getByRole('button', { name: '返回制作', exact: true }).click();
        await page.getByRole('button', { name: '回忆相册', exact: true }).click();
        await page.getByLabel('添加照片或短视频', { exact: true }).setInputFiles([
            { name: 'first-photo.png', mimeType: 'image/png', buffer: image },
            { name: 'first-live.mp4', mimeType: 'video/mp4', buffer: await fs.readFile(clip) },
            { name: 'ordinary.png', mimeType: 'image/png', buffer: second },
        ]);
        await page.getByText('已添加 3 项', { exact: true }).waitFor({ timeout: 20000 });
        await page.waitForFunction(() => document.querySelector('.media-album').getAttribute('aria-busy') === 'false');
        await select(page, 'first-photo.png');
        await annotate(page, '第一次见面', 2, '这张拍得不清楚，但那天我记得特别清楚。', wav);
        await select(page, 'first-live.mp4');
        await annotate(page, '第一次见面', 1, '一段会动的回忆');
        await select(page, 'ordinary.png');
        await annotate(page, '平凡的日子', 1, '普通的日子，也被认真记住了。');
        await page.getByRole('button', { name: '录一段话', exact: true }).click();
        try { await page.getByText('正在录音…', { exact: true }).waitFor({ timeout: 12000 }); }
        catch (error) {
            console.error('Recording status:', await page.locator('.story-note-status').textContent());
            console.error('Tracks:', await page.evaluate(() => fixtureTracks.map((track) => track.readyState)));
            throw error;
        }
        await page.waitForTimeout(700);
        await page.getByRole('button', { name: '停止录音', exact: true }).click();
        await page.getByText('录音已就绪', { exact: true }).waitFor();
        await page.getByRole('button', { name: '保存回忆', exact: true }).click();
        await page.getByText('回忆已保存', { exact: true }).waitFor();
        assert.equal(await page.evaluate(() => fixtureTracks.every((track) => track.readyState === 'ended')), true);
        await page.screenshot({ path: path.join(OUT, 'card-editor.png') });
        await page.getByRole('button', { name: '关闭相册', exact: true }).click();

        await page.getByRole('button', { name: '预览礼物', exact: true }).click();
        await page.getByRole('region', { name: '专属开场', exact: true }).waitFor();
        await page.waitForTimeout(900);
        assert.equal(await page.evaluate(() => __xmasStoryScene.opening), true);
        for (const name of ['回忆相册', '上传', '更多', '保存图片']) {
            assert.equal(await page.getByRole('button', { name, exact: true }).isVisible(), false, `Editing control visible: ${name}`);
        }
        await page.screenshot({ path: path.join(OUT, 'opening-desktop.png') });
        await page.getByRole('button', { name: '打开这份回忆', exact: true }).click();
        await page.getByRole('button', { name: '树顶的礼物尚未点亮', exact: true }).click();
        assert.equal(await page.locator('.story-finale').isVisible(), false);

        await page.getByRole('button', { name: '打开章节 第一次见面', exact: true }).click();
        await page.locator('xmas-tree[data-focus="video"]').waitFor();
        await page.waitForTimeout(1400);
        assert.equal(await page.locator('.story-card-label').innerText(), '第一次见面 · 1 / 2');
        await page.getByRole('button', { name: '下一张回忆', exact: true }).click();
        await page.locator('xmas-tree[data-focus="photo"]').waitFor();
        await page.getByRole('button', { name: '翻到背面', exact: true }).click();
        await page.waitForFunction(() => __xmasStoryScene.back && __xmasStoryScene.angle > 3);
        await page.waitForFunction(() => fixtureAudios.some((audio) => !audio.paused && audio.currentTime > 0));
        await waitViewed(page, 1);
        await page.screenshot({ path: path.join(OUT, 'card-back.png') });
        await page.getByRole('button', { name: '翻回正面', exact: true }).click();
        await page.waitForFunction(() => !__xmasStoryScene.back && __xmasStoryScene.angle < 0.1);
        assert.equal(await page.evaluate(() => fixtureAudios.filter((audio) => !audio.paused).length), 0);
        await page.getByRole('button', { name: '打开章节 平凡的日子', exact: true }).click();
        await waitViewed(page, 2);
        await page.getByRole('button', { name: '打开树顶的礼物', exact: true }).waitFor();
        await page.getByRole('button', { name: '放回', exact: true }).click();
        const star = await page.evaluate(() => {
            const box = document.querySelector('[data-tree-canvas]').getBoundingClientRect();
            return { x: box.x + projectedTopStar[0] * box.width, y: box.y + (1 - projectedTopStar[1]) * box.height };
        });
        await page.mouse.click(star.x, star.y);
        try { await page.getByRole('dialog', { name: '最后，想对你说', exact: true }).waitFor({ timeout: 6000 }); }
        catch (error) {
            console.error('Star click', star, await page.evaluate(({ x, y }) => ({
                target: document.elementFromPoint(x, y)?.outerHTML.slice(0, 500),
                star: projectedTopStar, scene: __xmasStoryScene, dataset: { ...document.querySelector('xmas-tree').dataset },
                toast: document.querySelector('[data-toast]').textContent,
            }), star));
            await page.screenshot({ path: path.join(OUT, 'star-click-failure.png') });
            throw error;
        }
        await page.waitForFunction(() => document.querySelector('.story-finale video')?.currentTime > 0.1);
        assert.match(await page.locator('.story-letter').innerText(), /那天我记得特别清楚/);
        await page.screenshot({ path: path.join(OUT, 'final-letter.png') });
        await page.getByRole('button', { name: '收好这份礼物', exact: true }).click();
        await page.getByRole('button', { name: '返回制作', exact: true }).click();
        assert.equal(await page.getByRole('button', { name: '回忆相册', exact: true }).isVisible(), true);

        await page.reload();
        await page.locator('xmas-tree[data-ready]').waitFor();
        await page.evaluate(() => __xmasStory.ready);
        assert.equal(await page.locator('h1').innerText(), '给小雨的圣诞回忆');
        const records = await page.evaluate(() => __xmasMedia.request('list').then((items) =>
            items.map(({ name, chapterId, backText, voice, order }) => ({ name, chapterId, backText, voice: voice?.size || 0, order }))));
        assert.equal(records.length, 3);
        assert.ok(records.filter((item) => item.voice).length === 2);
        await page.getByRole('button', { name: '更多', exact: true }).click();
        const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
        await page.getByRole('button', { name: '分享文件', exact: true }).click();
        const gift = await downloadPromise;
        const giftPath = path.join(OUT, 'story-gift.html');
        await gift.saveAs(giftPath);
        const giftHtml = await fs.readFile(giftPath, 'utf8');
        const giftData = JSON.parse(giftHtml.match(/<script type="application\/json" id="xmas-gift">([^<]*)<\/script>/)[1]);
        assert.equal(giftData.story.recipient, '小雨');
        assert.equal(giftData.story.chapters.length, 2);
        assert.ok(giftData.story.finaleVideo.data.length > 1000);
        assert.ok(giftData.items.filter((item) => item.voice?.data).length === 2);
        assert.deepEqual(errors, []);
        report.creator = { chapters: 2, cards: records, exportBytes: giftHtml.length };
        await context.close();

        const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
        const phone = await phoneContext.newPage();
        const phoneErrors = await boot(phone, pathToFileURL(giftPath).href);
        await phone.getByRole('region', { name: '专属开场', exact: true }).waitFor();
        assert.equal(await phone.getByRole('button', { name: '返回制作', exact: true }).isVisible(), false);
        await phone.screenshot({ path: path.join(OUT, 'opening-mobile.png') });
        await phone.getByRole('button', { name: '打开这份回忆', exact: true }).click();
        await phone.getByRole('button', { name: '打开章节 第一次见面', exact: true }).click();
        await phone.waitForTimeout(1400);
        await phone.getByRole('button', { name: '下一张回忆', exact: true }).click();
        await phone.getByRole('button', { name: '翻到背面', exact: true }).click();
        await phone.waitForFunction(() => __xmasStoryScene.angle > 3);
        await phone.screenshot({ path: path.join(OUT, 'card-back-mobile.png') });
        const fits = await phone.evaluate(() => {
            const controls = document.querySelector('.story-card-controls').getBoundingClientRect();
            return controls.left >= 0 && controls.right <= innerWidth && document.documentElement.scrollWidth === innerWidth;
        });
        assert.equal(fits, true);
        const blocked = await phone.evaluate(() => __xmasMedia.request('remove', { id: 'test' })
            .then(() => false, () => true));
        assert.equal(blocked, true);
        assert.deepEqual(phoneErrors, []);
        report.viewer = 'offline embedded gift restores chapters, notes, voices and finale; read-only mobile controls fit';
        await phoneContext.close();
        await fs.writeFile(path.join(OUT, 'story-verification.json'), JSON.stringify(report, null, 2));
        console.log(JSON.stringify(report, null, 2));
    } finally { await browser.close(); }
})().catch((error) => {
    console.error(error);
    console.error(JSON.stringify(report, null, 2));
    process.exitCode = 1;
});

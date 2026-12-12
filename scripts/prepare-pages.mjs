import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, assertContained, copyPublicFile, fileList, sha256, writeJson } from './release-files.mjs';

export function preparePages(output) {
    const build = spawnSync(process.execPath, [join(ROOT, 'scripts', 'build-video.mjs')], { cwd: ROOT, stdio: 'inherit' });
    if (build.status !== 0) throw new Error('The site build failed.');
    const assets = JSON.parse(readFileSync(join(ROOT, 'assets', 'video-manifest.json'), 'utf8'));
    if (assets.format !== 'stardust-assets-v1' || !Array.isArray(assets.files)) throw new Error('Invalid build asset manifest.');
    mkdirSync(output, { recursive: true });
    if (readdirSync(output).length) throw new Error(`Release output must be empty: ${output}`);
    for (const { path, bytes, sha256: expected } of assets.files) {
        if (!/^assets\/video\/[a-zA-Z0-9.-]+\.(?:js|woff2?|lzma)$/.test(path)) throw new Error(`Unexpected asset: ${path}`);
        const data = readFileSync(join(ROOT, path));
        if (data.length !== bytes || sha256(data) !== expected) throw new Error(`Build asset changed: ${path}`);
        copyPublicFile(join(ROOT, path), join(output, path), path);
    }
    for (const file of ['index.html', 'offline.html', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'assets/social-preview.png']) {
        copyPublicFile(join(ROOT, file), join(output, file), file);
    }
    for (const [source, destination] of [
        ['vendor/video-tree/LICENSE', 'licenses/Octy-10-xmas.txt'],
        ['vendor/lucide/LICENSE.txt', 'licenses/Lucide.txt'],
        ['vendor/licenses/MediaPipe-Apache-2.0.txt', 'licenses/MediaPipe-Apache-2.0.txt'],
        ['vendor/licenses/Font-OFL-1.1.txt', 'licenses/Font-OFL-1.1.txt'],
    ]) copyPublicFile(join(ROOT, source), join(output, destination), destination);
    writeFileSync(join(output, '.nojekyll'), '');
    const files = fileList(output);
    writeJson(join(output, 'site-manifest.json'), { format: 'stardust-pages-v1', files });
    console.log(`Prepared ${files.length} public website files. No browser album or personal gift was read.`);
}

function updateDefaultOutput() {
    const dist = join(ROOT, 'dist');
    mkdirSync(dist, { recursive: true });
    if (lstatSync(dist).isSymbolicLink() || realpathSync(dist) !== dist) {
        throw new Error('dist must be a real directory inside this project.');
    }
    const staging = mkdtempSync(join(dist, 'pages-build-'));
    preparePages(staging);
    const output = join(dist, 'pages');
    assertContained(dist, output);
    if (existsSync(output)) {
        if (lstatSync(output).isSymbolicLink() || realpathSync(output) !== output) throw new Error('Unsafe Pages output path.');
        const marker = join(output, 'site-manifest.json');
        if (!existsSync(marker) || JSON.parse(readFileSync(marker, 'utf8')).format !== 'stardust-pages-v1') {
            throw new Error('dist/pages contains files not created by this publisher. Choose a clean output folder.');
        }
        // Only synchronize generated paths. Never recursively delete an arbitrary folder.
        const allowed = new Set([...fileList(staging).map((file) => file.path)]);
        for (const file of fileList(output)) {
            if (!allowed.has(file.path)) throw new Error(`Unexpected file in dist/pages: ${file.path}; publication stopped.`);
        }
    }
    cpSync(staging, output, { recursive: true, dereference: false });
    console.log(`Pages output: ${output}`);
}

if (process.argv[1] && process.argv[1].endsWith('prepare-pages.mjs')) updateDefaultOutput();

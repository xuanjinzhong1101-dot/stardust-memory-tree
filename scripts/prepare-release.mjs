import { lstatSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { preparePages } from './prepare-pages.mjs';
import { ROOT, copyPublicFile, filesIn, fileList, writeJson } from './release-files.mjs';

const parent = join(ROOT, 'release');
mkdirSync(parent, { recursive: true });
if (lstatSync(parent).isSymbolicLink()) throw new Error('release must not be a symbolic link.');
const target = mkdtempSync(join(parent, 'stardust-release-'));
const pages = join(target, 'pages');
preparePages(pages);
const source = join(target, 'source');
mkdirSync(source, { recursive: true });

const roots = ['.github', 'scripts', 'tests', 'docs', 'vendor/lucide', 'vendor/video-tree', 'vendor/licenses'];
for (const folder of roots) {
    for (const file of filesIn(join(ROOT, folder))) {
        const label = file.slice(ROOT.length + 1).replaceAll('\\', '/');
        copyPublicFile(file, join(source, label), label);
    }
}
for (const folder of ['css', 'js']) {
    for (const file of filesIn(join(ROOT, folder))) {
        const label = file.slice(ROOT.length + 1).replaceAll('\\', '/');
        if (!/^js\/video-[^/]+\.js$|^css\/video-[^/]+\.css$/.test(label)) continue;
        copyPublicFile(file, join(source, label), label);
    }
}
for (const label of [
    '.gitignore', 'package.json', 'LICENSE', 'README.md', 'README.en.md',
    'PUBLISH.md', 'THIRD_PARTY_NOTICES.md', 'Start-ChristmasTree.cmd',
    'index.html', 'offline.html',
    'assets/video-manifest.json', 'assets/demo.gif', 'assets/preview.jpg', 'assets/social-preview.png',
]) copyPublicFile(join(ROOT, label), join(source, label), label);
const assets = fileList(pages).filter((file) => file.path.startsWith('assets/video/'));
for (const { path } of assets) copyPublicFile(join(ROOT, path), join(source, path), path);

const sourceFiles = fileList(source);
const pageFiles = fileList(pages);
writeJson(join(target, 'release-manifest.json'), {
    format: 'stardust-release-v1',
    source: { files: sourceFiles, bytes: sourceFiles.reduce((sum, file) => sum + file.bytes, 0) },
    pages: { files: pageFiles, bytes: pageFiles.reduce((sum, file) => sum + file.bytes, 0) },
    excluded: ['.git', '.local-server', 'images/* except public examples', '.env*', 'logs', 'exported personal gifts', 'browser storage'],
});
console.log(`RELEASE_DIRECTORY=${target}`);

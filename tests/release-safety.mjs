import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, assertPublicFile, assertContained, sha256 } from '../scripts/release-files.mjs';

assert.throws(() => assertPublicFile('.env', Buffer.from('PRIVATE=1')), /not allowed/);
assert.throws(() => assertPublicFile('.local-server/server.log', Buffer.from('log')), /not allowed/);
assert.throws(() => assertPublicFile('gift-for-you.html', Buffer.from('gift')), /not allowed/);
assert.throws(() => assertPublicFile('private.mp4', Buffer.from('video')), /not allowed/);
assert.throws(() => assertPublicFile('renamed.html', Buffer.from(
    '<script type="application/json" id="xmas-gift">{"items":[]}</script>')), /personal gift/);
const fakeToken = ['ghp', 'Z'.repeat(36)].join('_');
assert.throws(() => assertPublicFile('test.txt', Buffer.from(fakeToken)), /Potential credential/);
assert.throws(() => assertContained(ROOT, ROOT), /child path/);
assert.throws(() => assertContained(ROOT, join(ROOT, '..', 'elsewhere')), /child path/);
assertPublicFile('js/example.js', Buffer.from('const theme = "dream";'));

const manifest = JSON.parse(readFileSync(join(ROOT, 'dist/pages/site-manifest.json'), 'utf8'));
assert.equal(manifest.format, 'stardust-pages-v1');
for (const file of manifest.files) {
    const bytes = readFileSync(join(ROOT, 'dist/pages', file.path));
    assertPublicFile(file.path, bytes);
    assert.equal(bytes.length, file.bytes);
    assert.equal(sha256(bytes), file.sha256);
}
assert.ok(manifest.files.length > 20);
assert.ok(!manifest.files.some(({ path }) => path.startsWith('images/')));
console.log(`PASS: privacy exclusions, embedded-gift rejection, credential detection and ${manifest.files.length} site checksums.`);

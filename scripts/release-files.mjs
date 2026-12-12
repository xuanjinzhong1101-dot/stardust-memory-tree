import { createHash } from 'node:crypto';
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function assertContained(base, target) {
    const path = relative(base, target);
    if (!path || isAbsolute(path) || path === '..' || path.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`)) {
        throw new Error(`Expected a child path inside ${base}: ${target}`);
    }
}

export function filesIn(folder) {
    const files = [];
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const path = join(folder, entry.name);
        if (entry.isSymbolicLink()) throw new Error(`Symbolic links are not published: ${path}`);
        if (entry.isDirectory()) files.push(...filesIn(path));
        else if (entry.isFile()) files.push(path);
        else throw new Error(`Unsupported release entry: ${path}`);
    }
    return files;
}

export function assertPublicFile(name, bytes) {
    const normalized = name.replaceAll('\\', '/');
    if (/(^|\/)(?:\.git|\.local-server|node_modules|\.env(?:\.[^/]*)?|release)(?:\/|$)/i.test(normalized)
        || /\.(?:log|bak|zip|7z|mp4|mov|m4a|mp3|wav|webm)$/i.test(normalized)
        || /(?:^|\/)(?:gift-[^/]*|merry-christmas-[^/]*|[^/]*-gift|[^/]*-礼物)\.html$/i.test(normalized)) {
        throw new Error(`Private or runtime file is not allowed in the release: ${name}`);
    }
    if (bytes.length > 95 * 1024 * 1024) throw new Error(`Release file is too large: ${name}`);
    if (!/\.(?:html|css|js|mjs|cjs|json|md|yml|ps1|cmd|txt)$/i.test(name)) return;
    const text = bytes.toString('utf8');
    if (/<script\b[^>]*\btype=["']application\/json["'][^>]*\bid=["']xmas-gift["'][^>]*>/i.test(text)
        || /<script\b[^>]*\bid=["']xmas-gift["'][^>]*\btype=["']application\/json["'][^>]*>/i.test(text)) {
        // Ignore examples inside JS strings; an actual generated gift is never included.
        if (/\.html$/i.test(name)) throw new Error(`Embedded personal gift found: ${name}`);
    }
    const secrets = [
        /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
        /\bgithub_pat_[A-Za-z0-9_]{50,}\b/,
        /\bAKIA[A-Z0-9]{16}\b/,
        /-----BEGIN (?:OPENSSH |RSA |EC |DSA )?PRIVATE KEY-----/,
    ];
    if (secrets.some((pattern) => pattern.test(text))) throw new Error(`Potential credential found in ${name}; publication stopped.`);
}

export function copyPublicFile(from, to, label) {
    const root = realpathSync(ROOT);
    const source = realpathSync(from);
    assertContained(root, source);
    if (!lstatSync(from).isFile() || lstatSync(from).isSymbolicLink()) throw new Error(`Not a regular release file: ${from}`);
    const bytes = readFileSync(from);
    assertPublicFile(label, bytes);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    return { path: label.replaceAll('\\', '/'), bytes: bytes.length, sha256: sha256(bytes) };
}

export function fileList(folder) {
    return filesIn(folder).map((path) => {
        const data = readFileSync(path);
        const label = relative(folder, path).replaceAll('\\', '/');
        assertPublicFile(label, data);
        return { path: label, bytes: data.length, sha256: sha256(data) };
    }).sort((a, b) => a.path.localeCompare(b.path));
}

export function writeJson(path, data) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

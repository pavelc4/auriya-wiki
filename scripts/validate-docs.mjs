import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const errors = [];

async function filesIn(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => {
    const path = resolve(dir, entry.name);
    return entry.isDirectory() ? filesIn(path) : [path];
  }))).flat();
}

function outsideBlocks(text) {
  return text.replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\s*$/gm, '');
}

function prose(text) { return outsideBlocks(text).replace(/`[^`\n]+`/g, ''); }

function implementationBlocks(text) {
  return [...text.matchAll(/^```(rust|kotlin)\n([\s\S]*?)^```/gm)]
    .map(([, language, source]) => ({ language, source }));
}

assert.equal(prose('```sh\ncargo test -- --nocapture\n```\nText.'), '\nText.');
assert.equal(prose('Use `--flag` here.'), 'Use  here.');
assert.deepEqual(implementationBlocks('```rust\nlet value = 1;\n```\n'), [
  { language: 'rust', source: 'let value = 1;\n' },
]);

const docs = (await filesIn(resolve(root, 'src/content/docs')))
  .filter((path) => /\.mdx?$/.test(path));
let sections = 0;
let bilingualPairs = 0;
let implementationExamples = 0;
for (const path of docs) {
  const text = await readFile(path, 'utf8');
  const name = relative(root, path);
  const body = prose(text);
  const docPath = relative(resolve(root, 'src/content/docs'), path);
  if (!docPath.startsWith('id/')) {
    const translatedPath = resolve(root, 'src/content/docs/id', docPath);
    try {
      const translated = await readFile(translatedPath, 'utf8');
      const examples = implementationBlocks(text);
      bilingualPairs++;
      implementationExamples += examples.length;
      if (JSON.stringify(examples) !== JSON.stringify(implementationBlocks(translated))) {
        errors.push(`${name}: Rust/Kotlin examples differ between languages`);
      }
    } catch {
      errors.push(`${name}: missing Indonesian page`);
    }
  }
  if (/[\u2013\u2014]/.test(text)) errors.push(`${name}: contains a banned dash`);
  if (/\S (?:-|--) \S/.test(body)) errors.push(`${name}: contains a spaced dash`);
  if (/^\s*(?:[-*]|\d+\.)\s+\*\*[^*]+:\*\*/m.test(body)) {
    errors.push(`${name}: bold-colon list label`);
  }
  let previous = 1;
  for (const heading of body.matchAll(/^(#{1,6})\s+(.+)$/gm)) {
    const level = heading[1].length;
    sections++;
    if (level === 1 || level > previous + 1) errors.push(`${name}: heading level ${level} at ${heading[2]}`);
    previous = level;
  }
  let columns = null;
  for (const line of outsideBlocks(text).split('\n')) {
    if (!/^\s*\|/.test(line)) {
      columns = null;
      continue;
    }
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/);
    if (columns !== null && columns !== cells.length) errors.push(`${name}: unbalanced table row`);
    columns = cells.length;
    if (cells.some((cell) => cell.trim() === '')) errors.push(`${name}: empty table cell`);
  }
}

const htmlFiles = (await filesIn(dist)).filter((path) => extname(path) === '.html');
const pages = new Map(await Promise.all(htmlFiles.map(async (path) => [path, await readFile(path, 'utf8')])));
const diagramPages = [
  'architecture/components', 'architecture/data-flow', 'architecture/data-model',
  'architecture/module-lifecycle', 'architecture/overview', 'architecture/use-cases',
  'development/ci-cd', 'getting-started/configuration', 'internals/binder-ipc',
  'internals/fps-detection', 'internals/game-detection', 'internals/ipc-protocol',
  'internals/kala-research', 'internals/profile-scheduler', 'reference/blacklist',
  'reference/stats-api',
];
for (const locale of ['', 'id/']) {
  for (const route of diagramPages) {
    const page = pages.get(resolve(dist, locale, route, 'index.html'));
    if (!page?.includes('class="architecture-diagram')) {
      errors.push(`${locale}${route}: missing rendered architecture diagram`);
    }
  }
}
let links = 0;
for (const [path, html] of pages) {
  const name = relative(dist, path);
  if (!/<html\b[^>]*\blang="[^"]+"/.test(html)) errors.push(`${name}: missing language`);
  if ((html.match(/<h1\b/g) || []).length !== 1) errors.push(`${name}: expected one h1`);
  if (!/<title>[^<]+<\/title>/.test(html)) errors.push(`${name}: missing title`);
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] || '';
  let headingLevel = 0;
  for (const heading of main.matchAll(/<h([1-6])\b/g)) {
    const level = Number(heading[1]);
    if (level > headingLevel + 1) errors.push(`${name}: skipped rendered heading level`);
    headingLevel = level;
  }
  for (const image of html.matchAll(/<img\b[^>]*>/g)) {
    if (!/\balt="[^"]*"/.test(image[0])) errors.push(`${name}: image without alt`);
    if (!/\bwidth=/.test(image[0]) || !/\bheight=/.test(image[0])) errors.push(`${name}: image without dimensions`);
    const diagramPath = image[0].match(/\bsrc="(\/diagrams\/[^"<>]+\.svg)"/)?.[1];
    if (diagramPath) {
      try {
        const svg = await readFile(resolve(dist, `.${diagramPath}`), 'utf8');
        const box = svg.match(/\bviewBox="([^"]+)"/)?.[1].split(/\s+/).map(Number);
        const width = Number(image[0].match(/\bwidth="?(\d+)/)?.[1]);
        const height = Number(image[0].match(/\bheight="?(\d+)/)?.[1]);
        if (!box || width !== Math.ceil(box[2]) || height !== Math.ceil(box[3])) {
          errors.push(`${name}: diagram dimensions differ from ${diagramPath}`);
        }
        if (!/<title\b/.test(svg) || !/<desc\b/.test(svg)) {
          errors.push(`${name}: diagram lacks accessible title/description`);
        }
      } catch {
        errors.push(`${name}: unreadable diagram ${diagramPath}`);
      }
    }
  }
  for (const match of html.matchAll(/\b(?:href|src)="([^"<>]+)"/g)) {
    const value = match[1].replaceAll('&amp;', '&');
    if (/^(?:[a-z]+:|\/\/)/i.test(value)) continue;
    links++;
    const url = new URL(value, `https://auriya.pages.dev/${name.replace(/index\.html$/, '')}`);
    const decoded = decodeURIComponent(url.pathname);
    let target = resolve(dist, `.${decoded}`);
    try {
      if ((await stat(target)).isDirectory()) target = resolve(target, 'index.html');
      await stat(target);
    } catch {
      errors.push(`${name}: missing ${value}`);
      continue;
    }
    if (url.hash && pages.has(target)) {
      const anchor = decodeURIComponent(url.hash.slice(1));
      if (!pages.get(target).includes(`id="${anchor}"`)) errors.push(`${name}: missing anchor ${value}`);
    }
  }
}

console.log(JSON.stringify({ documents: docs.length, bilingualPairs, implementationExamples, sections, pages: pages.size, links, errors: [...new Set(errors)] }, null, 2));
if (errors.length) process.exitCode = 1;

#!/usr/bin/env node
// Build Pinochle, two ways (method after block_drop's build):
//   dist/pinochle.html  one self-contained page; CSS and JS inlined, nothing fetched
//   dist/site/          the same page plus a service worker, so a hosted copy installs and opens offline
//   node scripts/build.mjs
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BUILD = {
  src: 'src', out: 'dist/pinochle.html', site: 'dist/site', modules: ['engine.mjs', 'ai.mjs', 'settings.mjs', 'ui.mjs'], icon: 'icon.png',
  manifest: {
    name: 'Pinochle', short_name: 'Pinochle', start_url: './', scope: './', display: 'standalone', background_color: '#f4f3f0', theme_color: '#f4f3f0',
    icons: [{ src: 'icon.png', sizes: '512x512', type: 'image/png' }],
  },
  siteHead: '<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="icon.png">\n<meta name="apple-mobile-web-app-capable" content="yes">',
  register: "\nif ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');",
};

// Turns the ES modules into one classic script: drops local imports and `export` keywords, wraps it in a scope.
export function bundle(sources) {
  const body = sources
    .map((s) => s.replace(/^import\s[^;]+from\s+['"]\.\/[^'"]+['"];?\s*$/gm, '').replace(/^export\s+(?=(const|function|let|class)\b)/gm, ''))
    .join('\n');
  return `(() => {\n'use strict';\n${body}\n})();`;
}

export function build(root, outRoot = root) {
  const src = (f) => readFileSync(join(root, BUILD.src, f), 'utf8');
  const page = (head, tail) => {
    const script = bundle(BUILD.modules.map(src)) + tail;
    if (script.includes('</script')) throw new Error('script text contains </script');
    return src('page.html').replace('<!--HEAD-->\n', () => (head ? `${head}\n` : '')).replace('/*STYLE*/', () => src('style.css').trim()).replace('/*SCRIPT*/', () => script);
  };
  const out = join(outRoot, BUILD.out);
  const site = join(outRoot, BUILD.site);
  mkdirSync(dirname(out), { recursive: true });
  mkdirSync(site, { recursive: true });
  writeFileSync(out, page('', ''));

  const index = page(BUILD.siteHead, BUILD.register);
  const manifest = JSON.stringify(BUILD.manifest);
  // The cache is named after the content, so a new build replaces the old one.
  const version = createHash('sha256').update(index).update(manifest).update(readFileSync(join(root, BUILD.src, BUILD.icon))).digest('hex').slice(0, 12);
  writeFileSync(join(site, 'index.html'), index);
  writeFileSync(join(site, 'manifest.webmanifest'), manifest);
  writeFileSync(join(site, 'sw.js'), src('sw.js').replace('VERSION', version));
  copyFileSync(join(root, BUILD.src, BUILD.icon), join(site, BUILD.icon));
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  console.log(`built: ${build(root)} and ${BUILD.site}/`);
}

#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const INDEX_PATH = path.join(ROOT_DIR, 'index.html');
const OUT_PATH = path.join(ROOT_DIR, 'defender-standalone.html');

let html = fs.readFileSync(INDEX_PATH, 'utf8');

// Inline styles.css
const cssRegex = /<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/i;
const cssMatch = html.match(cssRegex);
if (cssMatch) {
  const cssPath = path.join(ROOT_DIR, cssMatch[1]);
  const cssText = fs.readFileSync(cssPath, 'utf8');
  html = html.replace(cssRegex, () => `<style>\n${cssText}\n</style>`);
}

// Inline all local <script src="..."></script> tags in exact order
const scriptRegex = /<script\s+src="([^"]+)"><\/script>/g;
html = html.replace(scriptRegex, (_, relPath) => {
  const fullPath = path.join(ROOT_DIR, relPath);
  const jsText = fs.readFileSync(fullPath, 'utf8').replace(/<\/script>/gi, '<\\/script>');
  return `<script>\n// --- ${relPath} ---\n${jsText}\n</script>`;
});

fs.writeFileSync(OUT_PATH, html, 'utf8');
console.log(`Built standalone playable HTML: ${OUT_PATH}`);

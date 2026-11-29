#!/usr/bin/env node
// Fails when source files contain non-ASCII characters (mojibake or typographic
// punctuation). Keeps the game copy ASCII-only so a Windows-1252 save cannot
// silently turn em dashes/arrows into text like "â€”" again.

import fs from 'node:fs';
import path from 'node:path';

const roots = ['src', 'app'].filter(root => fs.existsSync(root));
const bad = [];

function visit(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      visit(full);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      if (/[^\x00-\x7F]/.test(line)) {
        bad.push(`${full}:${index + 1}: ${line.trim()}`);
      }
    });
  }
}

for (const root of roots) visit(root);

if (bad.length > 0) {
  console.error('Non-ASCII source text found (use ASCII punctuation):');
  for (const line of bad.slice(0, 50)) console.error(`  ${line}`);
  if (bad.length > 50) console.error(`  ...and ${bad.length - 50} more`);
  process.exit(1);
}

console.log('Source text is ASCII-only.');

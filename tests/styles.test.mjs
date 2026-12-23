import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';

// Every stylesheet is loaded on every page, so a class styled in two of them breaks a page that never asked for it.
test('no two stylesheets give the same class its looks', () => {
  const where = new Map();
  for (const file of globSync('web/src/**/*.css')) {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '');
    for (const [, selectors] of css.matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const s of selectors.split(',')) {
      const name = /^\.[\w-]+$/.exec(s.trim())?.[0];
      if (name) where.set(name, (where.get(name) || new Set()).add(file));
    }
  }
  assert.ok(where.size > 200);
  assert.deepEqual([...where].filter(([, files]) => files.size > 1).map(([name, files]) => `${name}: ${[...files].join(', ')}`), []);
});

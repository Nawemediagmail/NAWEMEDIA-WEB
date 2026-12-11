import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { findBundleNoindexWithoutHeader } from '../lib/coverage.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sitio-bundle');

test('marca bundle con noindex solo en meta y sin X-Robots-Tag', () => {
  assert.deepEqual(findBundleNoindexWithoutHeader(dir, { headers: [] }), ['/presupuesto/']);
});

test('no marca si vercel.json ya declara X-Robots-Tag noindex para la ruta', () => {
  const cfg = { headers: [{ source: '/presupuesto/', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }] };
  assert.deepEqual(findBundleNoindexWithoutHeader(dir, cfg), []);
});

test('ignora páginas sin el marcador de reescritura del documento', () => {
  const plain = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sitio-sample');
  assert.deepEqual(findBundleNoindexWithoutHeader(plain, { headers: [] }), []);
});

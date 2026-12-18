import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESS_TYPES, businessInfo, isBusinessType, starterCatalog } from '../src/lib/business';
import { initialProducts } from '../src/utils/seedData';

test('every business type has labels in all three languages', () => {
  for (const b of BUSINESS_TYPES) {
    assert.equal(b.label.length, 3);
    assert.ok(b.label.every((l) => l.trim().length > 0), b.id);
    assert.ok(b.hint.every((l) => l.trim().length > 0), b.id);
  }
  assert.equal(new Set(BUSINESS_TYPES.map((b) => b.id)).size, BUSINESS_TYPES.length);
});

test('unknown or missing type falls back to kirana', () => {
  assert.equal(businessInfo(undefined).id, 'kirana');
  assert.equal(businessInfo('spaceship').id, 'kirana');
  assert.equal(isBusinessType('salon'), false);
  assert.equal(isBusinessType('beauty'), true);
});

test('starter catalog fits the business and has no made-up prices', () => {
  const grocery = starterCatalog('kirana', 'shop-1', initialProducts);
  assert.equal(grocery.length, initialProducts.length);
  assert.ok(grocery.every((p) => p.shop_id === 'shop-1' && p.stock_status === 'unknown'));

  const pharmacy = starterCatalog('medical', 'shop-2', initialProducts);
  assert.ok(pharmacy.length > 0);
  assert.ok(pharmacy.every((p) => p.shop_id === 'shop-2' && p.mrp_paise === undefined && p.supplier_name === ''));
  assert.ok(pharmacy.some((p) => /Paracetamol/.test(p.name)));
  assert.equal(new Set(pharmacy.map((p) => p.id)).size, pharmacy.length);

  assert.deepEqual(starterCatalog('other', 's', initialProducts), []);
  assert.ok(starterCatalog('services', 's', initialProducts).every((p) => p.low_stock_threshold === 0));
});

test('every translated server message still exists word for word on the server', async () => {
  const { readFileSync } = await import('node:fs');
  const { SERVER_MESSAGES } = await import('../src/components/common/PublicLang');
  const server = ['src/server/join.ts', 'src/server/accounts.ts'].map((f) => readFileSync(f, 'utf8')).join('\n');
  for (const msg of Object.keys(SERVER_MESSAGES)) assert.ok(server.includes(`'${msg}'`), msg);
});

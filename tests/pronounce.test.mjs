import test from 'node:test';
import assert from 'node:assert/strict';
import { pronounce } from '../shared/pronounce.js';

test('romanized Japanese is read mora by mora', () => {
  assert.deepEqual(pronounce('Goro Akabane'), { text: 'goh-roh ah-kah-bah-neh', ipa: 'ɡoɾo akabane', sure: true });
  assert.equal(pronounce('Kaede').text, 'kah-eh-deh');
  assert.equal(pronounce('Ryō Kenji').text, 'ryoh ken-jee');
  assert.equal(pronounce('Kousuke').ipa, 'koːsɯke');
  assert.equal(pronounce('Hokkaido').text, 'hok-kye-doh');
  assert.equal(pronounce('Shōta Aizawa').text, 'shoh-tah eye-zah-wah');
});

test('other names get an unsure English reading', () => {
  const p = pronounce('Elizabeth');
  assert.equal(p.sure, false);
  assert.match(p.text, /LIHZ/);
  assert.equal(pronounce('Mike').sure, false);
});

test('empty names give nothing', () => {
  assert.equal(pronounce(''), null);
  assert.equal(pronounce('   '), null);
});

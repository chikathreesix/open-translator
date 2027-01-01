const test = require('node:test');
const assert = require('node:assert');
const { resolveShortcutTarget, limitText, MAX_TEXT_LENGTH } = require('../shortcut-text');

const ALL = ['en', 'fr', 'ja', 'ko', 'zh'];

test('Japanese text goes to English when the target is Japanese', () => {
  assert.strictEqual(resolveShortcutTarget('今日は晴れです', 'ja', ALL), 'en');
  assert.strictEqual(resolveShortcutTarget('OpenAIのAPI documentation', 'ja', ALL), 'en');
});

test('Latin text goes to Japanese when the target is English', () => {
  assert.strictEqual(resolveShortcutTarget('Hello, world! 123', 'en', ALL), 'ja');
  assert.strictEqual(resolveShortcutTarget('Déjà vu', 'en', ALL), 'ja');
});

test('the selected target is respected otherwise', () => {
  assert.strictEqual(resolveShortcutTarget('今日は晴れです', 'en', ALL), 'en');
  assert.strictEqual(resolveShortcutTarget('Hello', 'ja', ALL), 'ja');
  assert.strictEqual(resolveShortcutTarget('Hello', 'fr', ALL), 'fr');
  assert.strictEqual(resolveShortcutTarget('今日は晴れです', 'fr', ALL), 'fr');
  assert.strictEqual(resolveShortcutTarget('안녕하세요 hello everyone', 'en', ALL), 'en');
  assert.strictEqual(resolveShortcutTarget('你好 hello everyone', 'en', ALL), 'en');
  assert.strictEqual(resolveShortcutTarget('Привет, мир', 'en', ALL), 'en');
  assert.strictEqual(resolveShortcutTarget('12345 !?', 'en', ALL), 'en');
});

test('a disabled language is never chosen', () => {
  assert.strictEqual(resolveShortcutTarget('今日は晴れです', 'ja', ['fr', 'ja']), 'fr');
  assert.strictEqual(resolveShortcutTarget('今日は晴れです', 'ja', ['ja']), 'ja');
  assert.strictEqual(resolveShortcutTarget('Hello', 'en', ['en', 'fr']), 'en');
});

test('long text is cut to the limit', () => {
  assert.deepStrictEqual(limitText('  hi \n'), { text: 'hi', truncated: false });
  assert.deepStrictEqual(limitText('a'.repeat(MAX_TEXT_LENGTH)).truncated, false);
  const cut = limitText('a'.repeat(MAX_TEXT_LENGTH + 1));
  assert.strictEqual(cut.text.length, MAX_TEXT_LENGTH);
  assert.strictEqual(cut.truncated, true);
  assert.strictEqual(limitText('a'.repeat(MAX_TEXT_LENGTH - 1) + '😀').text, 'a'.repeat(MAX_TEXT_LENGTH - 1));
});

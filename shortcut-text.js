// Pure text helpers for the Cmd+C+C shortcut. Loaded with require() in the main process
// and with a <script> tag in the main window.

const MAX_TEXT_LENGTH = 5000;

function hasKana(text) {
  return /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
}

function isMostlyLatin(text) {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Hangul}]/u.test(text)) {
    return false;
  }
  const letters = text.match(/\p{L}/gu) || [];
  const latin = text.match(/\p{Script=Latin}/gu) || [];
  return letters.length > 0 && latin.length / letters.length > 0.5;
}

// Picks the target language for copied text so that Japanese and English flip
// automatically. `enabled` lists the language codes that can be selected.
function resolveShortcutTarget(text, target, enabled) {
  if (target === 'ja' && hasKana(text)) {
    if (enabled.includes('en')) return 'en';
    // Japanese to Japanese is never useful, so take any other language if there is one.
    return enabled.find((code) => code !== 'ja' && code !== 'auto') || target;
  }
  if (target === 'en' && isMostlyLatin(text) && enabled.includes('ja')) {
    return 'ja';
  }
  // With Japanese disabled, Latin text may still be French or German, so English stays.
  return target;
}

function limitText(text) {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_TEXT_LENGTH) return { text: trimmed, truncated: false };
  // Do not leave half of a surrogate pair at the end.
  const cut = trimmed.slice(0, MAX_TEXT_LENGTH).replace(/[\uD800-\uDBFF]$/, '');
  return { text: cut, truncated: true };
}

if (typeof module !== 'undefined') {
  module.exports = { MAX_TEXT_LENGTH, hasKana, isMostlyLatin, resolveShortcutTarget, limitText };
}

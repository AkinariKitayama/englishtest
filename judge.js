// 答え合わせ。表記ゆれをある程度吸収して正誤を判定する。

const SEPARATORS = {
  // 英語はカンマが熟語の一部になりうるので区切りに使わない
  en: /[\/;、]/,
  ja: /[\/;、,・]/,
};

// かっこの中にある区切り文字は無視して分割する
function splitMeanings(text, lang) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && SEPARATORS[lang].test(ch)) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

function toHalf(text) {
  return text
    .normalize("NFKC")
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"');
}

function simplify(text, lang) {
  let t = text.toLowerCase().replace(/[~〜～…]|\.{2,}/g, " ");
  if (lang === "en") {
    return t.replace(/[.!?,"]/g, " ").replace(/\s+/g, " ").trim();
  }
  // カタカナとひらがなの違いは区別しない
  t = t.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  return t.replace(/[\s。.!?「」"]/g, "");
}

// 正解として認める文字列の一覧。(  )の中身は省略しても、書いても正解。
export function acceptedAnswers(answer, lang) {
  const text = toHalf(answer);
  const accepted = new Set();
  for (const part of [text, ...splitMeanings(text, lang)]) {
    accepted.add(simplify(part.replace(/\([^)]*\)/g, " "), lang));
    accepted.add(simplify(part.replace(/[()]/g, ""), lang));
  }
  accepted.delete("");
  return accepted;
}

// 複数の意味を並べて答えた場合は、すべて合っていれば正解
export function isCorrect(input, answer, lang) {
  const accepted = acceptedAnswers(answer, lang);
  const text = toHalf(input);
  const clean = (t) => simplify(t.replace(/[()]/g, ""), lang);
  if (accepted.has(clean(text))) return true;
  const parts = splitMeanings(text, lang).map(clean).filter(Boolean);
  return parts.length > 0 && parts.every((p) => accepted.has(p));
}

import { isCorrect } from "./judge.js";

// 周回テストの進行。状態はただのオブジェクトなので、そのまま保存・復元できる。
// phase: ask(出題中) → feedback(正誤表示) → … → roundEnd(周の終わり) → ask … → done

// 英文の [ ] で囲んだ部分が空欄になる。["He is ", "good", " at it."] のように、奇数番目が答え。
const BLANK = /[\[［]([^\]］]+)[\]］]/;
export const splitBlanks = (en) => en.split(BLANK).map((t, i) => (i % 2 ? t.trim() : t));
export const hasBlanks = (en) => BLANK.test(en);
export const isCloze = (item) => item.kind === "idiom" && hasBlanks(item.en);
// 空欄の種類。[word] は語句の手がかりなし、[*late / lately] は選択肢つき(*が正解)、
// [a > b > c] は並べかえ(正しい順に書く)。どれも答えは入力する
export function parseBlank(text) {
  if (text.includes(">")) {
    const order = text.split(">").map((t) => t.trim()).filter(Boolean);
    // 教科書と同じくアルファベット順に並べて見せる
    return { type: "order", choices: [...order].sort((a, b) => a.localeCompare(b, "en")), answer: order.join(" ") };
  }
  const options = text.split("/").map((t) => t.trim());
  const right = options.find((t) => t.startsWith("*"));
  if (right) return { type: "choice", choices: options.map((t) => t.replace(/^\*\s*/, "")), answer: right.slice(1).trim() };
  return { type: "input", answer: text };
}

const checkBlank = (given, text) => isCorrect(given, parseBlank(text).answer, "en");

// 空欄のない英文(4語以上で . ? ! で終わる)は和訳問題になる
export const isSentence = (en) => !hasBlanks(en) && /[.?!]["'”’]?$/.test(en.trim()) && en.trim().split(/\s+/).length >= 4;
export const isTranslation = (item) => item.kind === "idiom" && isSentence(item.en);
export const plainEn = (item) => (isCloze(item) ? splitBlanks(item.en).map((t, i) => (i % 2 ? parseBlank(t).answer : t)).join("") : item.en);

// 同じ英語かどうかを比べるためのキー。種類・訳・空欄の位置・大文字小文字・記号の違いは無視する
export const englishKey = (en) =>
  splitBlanks(en).map((t, i) => (i % 2 ? parseBlank(t).answer : t)).join("")
    .normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'")
    .replace(/[~〜～…]|[.,!?"“”]/g, " ").replace(/\s+/g, " ").trim();

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createQuiz(items, { dir, limit }) {
  const cards = shuffle(items)
    .slice(0, limit || items.length)
    .map(({ id, kind, en, ja, note }) => ({ id, kind, en, ja, note }));
  return { dir, round: 1, queue: cards, pos: 0, missed: [], history: [], phase: "ask", last: null, streak: 0 };
}

export function current(quiz) {
  const card = quiz.queue[quiz.pos];
  if (isCloze(card)) {
    // 穴埋めは向きの設定によらず、日本語文を見て英文を完成させる
    return { cloze: true, parts: splitBlanks(card.en), question: card.ja, answer: plainEn(card), note: card.note, from: "ja", to: "en" };
  }
  if (isTranslation(card)) {
    return { translation: true, question: card.en, answer: card.ja, note: card.note, from: "en", to: "ja" };
  }
  const [from, to] = quiz.dir === "ja-en" ? ["ja", "en"] : ["en", "ja"];
  return { question: card[from], answer: card[to], note: card.note, from, to };
}

// 穴埋めのinputは、空欄ごとの答えの配列
export function answer(quiz, input) {
  if (quiz.phase !== "ask") return;
  const { cloze, translation, parts, answer: correct, to } = current(quiz);
  const given = [input].flat().map((t) => t.trim());
  const results = cloze
    ? parts.filter((_, i) => i % 2).map((word, i) => checkBlank(given[i] ?? "", word))
    : [!translation && isCorrect(given[0], correct, to)];
  const ok = results.every(Boolean);
  if (!ok) quiz.missed.push(quiz.queue[quiz.pos]);
  const before = quiz.streak || 0;
  quiz.last = { input: cloze ? given : given[0], results, ok, before };
  // 和訳は書き方がいろいろあるので、模範訳と見比べて自分で採点する
  if (translation && given[0]) quiz.last.selfCheck = true;
  quiz.streak = ok ? before + 1 : 0; // 連続正解数
  quiz.phase = "feedback";
}

// 漢字とかなの違いなどで不正解になったとき、自分で正解に直す
export function markCorrect(quiz) {
  if (quiz.phase !== "feedback" || quiz.last.ok) return;
  quiz.missed.pop();
  quiz.last.ok = true;
  quiz.last.selfCheck = false;
  quiz.streak = (quiz.last.before || 0) + 1;
}

export function next(quiz) {
  if (quiz.phase !== "feedback") return;
  quiz.last = null;
  quiz.pos++;
  if (quiz.pos < quiz.queue.length) {
    quiz.phase = "ask";
    return;
  }
  quiz.history.push({ total: quiz.queue.length, correct: quiz.queue.length - quiz.missed.length });
  quiz.phase = quiz.missed.length ? "roundEnd" : "done";
}

// 間違えた問題だけで次の周を始める
export function startNextRound(quiz) {
  if (quiz.phase !== "roundEnd") return;
  quiz.queue = shuffle(quiz.missed);
  quiz.missed = [];
  quiz.pos = 0;
  quiz.round++;
  quiz.phase = "ask";
}

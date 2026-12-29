import { isCorrect } from "./judge.js";

// 周回テストの進行。状態はただのオブジェクトなので、そのまま保存・復元できる。
// phase: ask(出題中) → feedback(正誤表示) → … → roundEnd(周の終わり) → ask … → done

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
    .map(({ id, en, ja }) => ({ id, en, ja }));
  return { dir, round: 1, queue: cards, pos: 0, missed: [], history: [], phase: "ask", last: null, streak: 0 };
}

export function current(quiz) {
  const card = quiz.queue[quiz.pos];
  const [from, to] = quiz.dir === "ja-en" ? ["ja", "en"] : ["en", "ja"];
  return { question: card[from], answer: card[to], from, to };
}

export function answer(quiz, input) {
  if (quiz.phase !== "ask") return;
  const { answer: correct, to } = current(quiz);
  const ok = isCorrect(input, correct, to);
  if (!ok) quiz.missed.push(quiz.queue[quiz.pos]);
  const before = quiz.streak || 0;
  quiz.last = { input: input.trim(), ok, before };
  quiz.streak = ok ? before + 1 : 0; // 連続正解数
  quiz.phase = "feedback";
}

// 漢字とかなの違いなどで不正解になったとき、自分で正解に直す
export function markCorrect(quiz) {
  if (quiz.phase !== "feedback" || quiz.last.ok) return;
  quiz.missed.pop();
  quiz.last.ok = true;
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

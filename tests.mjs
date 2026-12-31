import test from "node:test";
import assert from "node:assert/strict";
import { isCorrect } from "./judge.js";
import * as Q from "./quiz.js";

test("英語の答え合わせ", () => {
  assert.ok(isCorrect("Apple ", "apple", "en"));
  assert.ok(isCorrect("ａｐｐｌｅ", "apple", "en"));
  assert.ok(isCorrect("look forward to", "look forward to ~", "en"));
  assert.ok(isCorrect("don’t mind", "don't mind", "en"));
  assert.ok(isCorrect("colour", "color / colour", "en"));
  assert.ok(isCorrect("not only A but also B", "not only A, but also B", "en"));
  assert.ok(!isCorrect("aple", "apple", "en"));
  assert.ok(!isCorrect("", "apple", "en"));
  assert.ok(!isCorrect("~", "apple", "en"));
});

test("日本語の答え合わせ", () => {
  assert.ok(isCorrect("達成する", "（〜を）達成する、成し遂げる", "ja"));
  assert.ok(isCorrect("を達成する", "（〜を）達成する、成し遂げる", "ja"));
  assert.ok(isCorrect("成し遂げる", "（〜を）達成する、成し遂げる", "ja"));
  assert.ok(isCorrect("成し遂げる、達成する", "（〜を）達成する、成し遂げる", "ja"));
  assert.ok(isCorrect("りんご", "リンゴ", "ja"));
  assert.ok(isCorrect("世話をする", "(人、物の)世話をする", "ja"));
  assert.ok(!isCorrect("人", "(人、物の)世話をする", "ja"));
  assert.ok(!isCorrect("達成する、食べる", "達成する", "ja"));
});

test("間違えた問題だけで周回し、全問正解で終わる", () => {
  const items = ["a", "b", "c"].map((x) => ({ id: x, en: x, ja: x + "訳" }));
  const q = Q.createQuiz(items, { dir: "ja-en" });
  while (q.phase !== "roundEnd") {
    Q.answer(q, Q.current(q).answer === "a" ? "a" : "x");
    Q.next(q);
  }
  assert.deepEqual(q.history, [{ total: 3, correct: 1 }]);
  Q.startNextRound(q);
  assert.deepEqual(q.queue.map((c) => c.id).sort(), ["b", "c"]);
  Q.answer(q, "x");
  Q.markCorrect(q);
  Q.next(q);
  Q.answer(q, Q.current(q).answer);
  Q.next(q);
  assert.equal(q.phase, "done");
  assert.equal(q.round, 2);
});

test("出題数を制限できる", () => {
  const items = Array.from({ length: 30 }, (_, i) => ({ id: i, en: "e" + i, ja: "j" + i }));
  assert.equal(Q.createQuiz(items, { dir: "en-ja", limit: 10 }).queue.length, 10);
  assert.equal(Q.createQuiz(items, { dir: "en-ja", limit: 0 }).queue.length, 30);
});

test("無記入は不正解、連続正解数を数える", () => {
  const items = ["a", "b", "c", "d"].map((x) => ({ id: x, en: x, ja: x + "訳" }));
  const q = Q.createQuiz(items, { dir: "ja-en" });
  const right = () => { Q.answer(q, Q.current(q).answer); };
  right(); Q.next(q); right();
  assert.equal(q.streak, 2);
  Q.next(q);
  Q.answer(q, "x");
  assert.equal(q.streak, 0);
  Q.markCorrect(q);
  assert.equal(q.streak, 3);
  Q.next(q);
  Q.answer(q, "");
  assert.equal(q.last.ok, false);
  assert.equal(q.missed.length, 1);
  assert.equal(q.streak, 0);
});

test("穴埋めは空欄ごとに判定し、すべて合えば正解", () => {
  const items = [{ id: 1, kind: "idiom", en: "Please [turn] ［off］ the light.", ja: "電気を消して。", note: "解説" }];
  for (const [input, results] of [
    [["Turn", "off "], [true, true]], [["turn", "of"], [true, false]], [["", ""], [false, false]],
  ]) {
    const q = Q.createQuiz(items, { dir: "en-ja" });
    const c = Q.current(q);
    assert.equal(c.question, "電気を消して。");
    assert.equal(c.answer, "Please turn off the light.");
    assert.equal(c.note, "解説");
    Q.answer(q, input);
    assert.deepEqual(q.last.results, results);
    assert.equal(q.last.ok, results.every(Boolean));
  }
  assert.equal(Q.isCloze({ kind: "word", en: "a [an]" }), false);
});

test("和訳は自己採点、無記入は不正解", () => {
  const items = [{ id: 1, kind: "idiom", en: "You can do anything.", ja: "何でも、できる。" }];
  const q = Q.createQuiz(items, { dir: "ja-en" });
  assert.equal(Q.current(q).question, "You can do anything.");
  Q.answer(q, "できる");
  assert.ok(q.last.selfCheck);
  assert.equal(q.missed.length, 1);
  Q.markCorrect(q);
  assert.equal(q.missed.length, 0);
  assert.equal(q.last.selfCheck, false);
  const blank = Q.createQuiz(items, { dir: "en-ja" });
  Q.answer(blank, " ");
  assert.ok(!blank.last.ok && !blank.last.selfCheck);
  assert.equal(Q.isTranslation({ kind: "idiom", en: "look forward to ~" }), false);
});

test("選択と並べかえ", () => {
  const run = (en, input) => {
    const q = Q.createQuiz([{ id: 1, kind: "idiom", en, ja: "訳" }], { dir: "en-ja" });
    Q.answer(q, [input]);
    return q.last.ok;
  };
  const choice = "my [*late / lately] husband";
  assert.deepEqual(Q.parseBlank("*late / lately"), { type: "choice", choices: ["late", "lately"], answer: "late" });
  assert.ok(run(choice, "Late "));
  assert.ok(!run(choice, "lately"));
  assert.ok(!run(choice, ""));
  const order = "Write [your > name > at > the > top > of > the > sheet].";
  assert.deepEqual(Q.parseBlank("your > name > at > the > top > of > the > sheet").choices, ["at", "name", "of", "sheet", "the", "the", "top", "your"]);
  assert.ok(run(order, "Your name at the  top of the sheet."));
  assert.ok(!run(order, "your name at the top of the"));
  assert.equal(Q.plainEn({ kind: "idiom", en: order }), "Write your name at the top of the sheet.");
  assert.ok(run("There were no [rooms available / vacancies].", "vacancies"));
});

test("同じ英語かどうかの比較", () => {
  const same = (a, b) => Q.englishKey(a) === Q.englishKey(b);
  assert.ok(same("Apple ", "ａｐｐｌｅ"));
  assert.ok(same("look forward to ~", "look forward to"));
  assert.ok(same("Please [fill] [out] this form.", "Please fill [out] this form"));
  assert.ok(same("my [*late / lately] husband", "my late husband"));
  assert.ok(!same("late", "lately"));
  assert.ok(!same("economic", "economical"));
});

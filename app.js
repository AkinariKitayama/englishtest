import * as store from "./store.js";
import * as Q from "./quiz.js";
import * as fx from "./effects.js";

const QUIZ_KEY = "englishtest.quiz";
const SETTINGS_KEY = "englishtest.settings";
const KINDS = { word: "単語", idiom: "熟語" };
const LANGS = { en: "英語", ja: "日本語" };
const app = document.getElementById("app");

let tab = "test";
let quiz = null;
let settings = { kind: "word", dir: "en-ja", limit: 0, custom: 15, ...loadJSON(SETTINGS_KEY) };
let addKind = "word";
let filter = { kind: "all", text: "" };

// ---- 部品 ----

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== "list") el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

let toastTimer;
function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

// 通信を伴う操作。二重送信を防ぎ、失敗したら知らせる。
async function run(button, task) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    await task();
  } catch (e) {
    console.error(e);
    toast(e.code === "invalid_credentials" ? "メールアドレスかパスワードが違います"
      : e.code === "PGRST204" ? "解説を保存する準備がまだです。Supabaseで add-note.sql を実行してください"
      : "保存・通信に失敗しました。接続を確認してもう一度試してください");
  } finally {
    button.disabled = false;
  }
}

function choice(label, options, value, onpick) {
  const name = "c" + Math.random().toString(36).slice(2);
  return h("fieldset", { className: "choice" },
    h("legend", {}, label),
    h("div", { className: "choice-row" }, options.map(([v, text]) =>
      h("label", {},
        h("input", { type: "radio", name, checked: v === value, onchange: () => onpick(v) }),
        h("span", {}, text)))));
}

function textField(label, props) {
  return h("label", { className: "field" }, h("span", {}, label),
    h("input", { type: "text", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: false, ...props }));
}

function render() {
  if (store.isCloud && !store.getUser()) return app.replaceChildren(loginView());
  if (quiz) return renderQuiz();
  app.replaceChildren(header(), tab === "test" ? testView() : bookView());
}

function header() {
  const tabButton = (id, text) => h("button", {
    type: "button", "aria-current": tab === id ? "page" : "false",
    onclick: () => { tab = id; render(); },
  }, text);
  return h("header", {}, h("h1", {}, "英語テスト"),
    h("nav", {}, tabButton("test", "テスト"), tabButton("book", "単語帳")));
}

// ---- ログイン ----

function loginView() {
  const email = textField("メールアドレス", { type: "email", autocomplete: "username", required: true });
  const pass = textField("パスワード", { type: "password", autocomplete: "current-password", required: true });
  const button = h("button", { className: "primary" }, "ログイン");
  return h("form", {
    className: "login",
    onsubmit: (e) => {
      e.preventDefault();
      run(button, async () => {
        await store.login(email.querySelector("input").value.trim(), pass.querySelector("input").value);
        render();
        await sync();
      });
    },
  }, h("h1", {}, "英語テスト"), email, pass, button);
}

// ---- テストの設定 ----

function testView() {
  const pool = store.getItems().filter((x) => settings.kind === "all" || x.kind === settings.kind);
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  const set = (key) => (v) => { settings[key] = v; save(); render(); };
  const isCustom = settings.limit === "custom";
  const count = () => Math.min((isCustom ? settings.custom : settings.limit) || pool.length, pool.length);
  const start = h("button", {
    className: "primary", type: "button",
    onclick: () => { quiz = Q.createQuiz(pool, { dir: settings.dir, limit: count() }); saveQuiz(); render(); },
  });
  const drawStart = () => {
    start.disabled = isCustom && !settings.custom;
    start.textContent = start.disabled ? "問題数を入力してください" : `${count()}問でテストを始める`;
  };
  drawStart();
  const saved = loadQuiz();
  return h("section", {},
    saved && h("div", { className: "notice" },
      h("p", {}, `${saved.round}周目の途中のテストがあります`),
      h("button", { type: "button", onclick: () => { quiz = saved; render(); } }, "続きから")),
    choice("範囲", [["word", "単語"], ["idiom", "熟語"], ["all", "両方"]], settings.kind, set("kind")),
    choice("向き", [["en-ja", "英 → 日"], ["ja-en", "日 → 英"]], settings.dir, set("dir")),
    pool.some((x) => Q.isCloze(x) || Q.isTranslation(x)) && h("p", { className: "hint" }, "穴埋めと和訳の問題は、向きに関係なく教科書と同じ形で出ます。"),
    choice("出題数", [[0, "全部"], [10, "10問"], [20, "20問"], [50, "50問"], ["custom", "指定"]], settings.limit, set("limit")),
    isCustom && textField(`問題数（登録済み ${pool.length}問）`, {
      inputMode: "numeric", maxLength: 4, value: settings.custom || "",
      onfocus: (e) => e.target.select(),
      oninput: (e) => {
        settings.custom = parseInt(e.target.value.normalize("NFKC").replace(/\D/g, ""), 10) || 0;
        save();
        drawStart();
      },
    }),
    pool.length
      ? start
      : h("div", { className: "empty" },
          h("p", {}, `${KINDS[settings.kind] ?? "単語"}がまだ登録されていません。`),
          h("button", {
            className: "primary", type: "button",
            onclick: () => { tab = "book"; if (settings.kind !== "all") addKind = settings.kind; render(); },
          }, `${KINDS[settings.kind] ?? "単語"}を追加する`)));
}

// ---- テスト ----

function saveQuiz() {
  if (quiz && quiz.phase !== "done") localStorage.setItem(QUIZ_KEY, JSON.stringify(quiz));
  else localStorage.removeItem(QUIZ_KEY);
}

function loadJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

const loadQuiz = () => loadJSON(QUIZ_KEY);

function leaveQuiz() {
  quiz = null;
  render();
}

function renderQuiz() {
  if (quiz.phase === "roundEnd" || quiz.phase === "done") return app.replaceChildren(resultView());

  // スマホのキーボードが閉じないよう、入力欄は作り直さずに中身だけ更新する
  const count = h("p", { className: "count" });
  const bar = h("progress");
  const question = h("p", { className: "question" });
  const stage = h("div", { className: "stage" }, question);
  const feedback = h("div", { className: "feedback", "aria-live": "polite" });
  const newInput = (props) => h("input", {
    type: "text", autocomplete: "off", autocapitalize: "off", autocorrect: "off",
    spellcheck: false, enterkeyhint: "go", ...props,
  });
  const single = newInput({ className: "answer" });
  const area = h("div", {}, single);
  let fields = [single];
  let shownCard = null;
  const submit = h("button", { className: "primary" });
  const fix = h("button", { type: "button", onclick: () => { Q.markCorrect(quiz); step(); celebrate(); } }, "正解にする");
  const wrong = h("button", { type: "button", onclick: () => { Q.next(quiz); changedAt = Date.now(); step(); } }, "違った");
  const sound = h("button", { type: "button", className: "plain", onclick: () => {
    fx.setMuted(!fx.isMuted());
    drawSound();
    focusField();
  } });
  const drawSound = () => { sound.textContent = fx.isMuted() ? "音 オフ" : "音 オン"; };
  let changedAt = 0; // 問題か正誤表示に切り替わった時刻

  // 出題中は最初の空欄、答えたあとは最後の欄(Enterで次へ進める)
  const focusField = () => {
    if (quiz.last?.selfCheck) fix.focus(); // キーボードを閉じて、模範訳と見比べられるようにする
    else fields.at(quiz.phase === "ask" ? 0 : -1).focus();
  };

  // 選択と並べかえ。入力欄と同じように value / focus / classList で扱えるようにする
  function picker({ type, choices }) {
    let picked = []; // 選んだ語句の番号
    let text = "";
    const slot = h("span", { className: `slot ${type}`, "aria-live": "polite" });
    const items = choices.map((label, i) => h("button", { type: "button", onclick: () => pick(i) }, label));
    const buttons = h("div", { className: "picks", lang: "en" }, items);

    function pick(i) {
      if (quiz.phase !== "ask") return;
      if (type === "choice") picked = [i];
      else picked = picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i];
      text = picked.map((x) => choices[x]).join(" ");
      draw();
      if (type === "choice" || picked.length === choices.length) submit.focus();
    }

    function draw() {
      const editable = type === "order" && quiz.phase === "ask" && picked.length;
      slot.replaceChildren(...(editable
        ? picked.map((i) => h("button", { type: "button", "aria-label": `${choices[i]}を戻す`, onclick: () => pick(i) }, choices[i]))
        : [text || "\u00a0"]));
      items.forEach((b, i) => {
        b.setAttribute("aria-pressed", String(picked.includes(i)));
        b.classList.toggle("used", type === "order" && picked.includes(i));
      });
      buttons.hidden = quiz.phase !== "ask";
    }

    const field = {
      get value() { return text; },
      set value(v) { text = v; picked = []; draw(); },
      classList: slot.classList,
      focus: () => (quiz.phase === "ask" ? document.activeElement?.blur() : submit.focus()),
    };
    return { field, slot, buttons };
  }

  // 教科書と同じく、英文の途中に ( ) の入力欄を並べる
  function buildCloze(parts) {
    fields = [];
    const total = (parts.length - 1) / 2;
    const picks = [];
    const sentence = parts.map((part, i) => {
      if (i % 2 === 0) return part;
      const n = fields.length;
      const blank = Q.parseBlank(part);
      if (blank.type !== "input") {
        const { field, slot, buttons } = picker(blank);
        fields.push(field);
        picks.push(buttons);
        return blank.type === "order" ? slot : h("span", { className: "paren" }, "(", slot, ")");
      }
      const goNext = () => fields[n + 1].focus();
      const isLast = n === total - 1;
      const field = newInput({
        className: /\S \w/.test(part) ? "blank wide" : "blank", lang: "en", enterkeyhint: isLast ? "go" : "next",
        "aria-label": `空欄${n + 1}（全${total}か所）`,
        onkeydown: (e) => {
          if (e.key === "Enter" && !e.isComposing && !isLast && quiz.phase === "ask") {
            e.preventDefault();
            goNext();
          }
        },
        oninput: () => { // スペースでも次の空欄へ進む
          if (quiz.phase !== "ask" || part.includes(" ") || !/\S\s$/.test(field.value)) return;
          field.value = field.value.trim();
          if (!isLast) goNext();
        },
      });
      fields.push(field);
      return h("span", { className: "paren" }, "(", field, ")");
    });
    area.replaceChildren(h("p", { className: "sentence", lang: "en" }, sentence), ...picks);
  }

  function showCard(card) {
    if (shownCard === quiz.queue[quiz.pos]) return;
    shownCard = quiz.queue[quiz.pos];
    if (card.cloze) return buildCloze(card.parts);
    fields = [single];
    if (!single.isConnected || single.parentNode !== area) area.replaceChildren(single);
    single.lang = card.to;
    single.placeholder = `${LANGS[card.to]}で入力`;
    single.setAttribute("aria-label", `${LANGS[card.to]}で答える`);
  }

  function give() {
    const texts = fields.map((f) => f.value);
    Q.answer(quiz, shownCard && Q.isCloze(shownCard) ? texts : texts[0]);
    changedAt = Date.now();
    step();
    if (quiz.last.ok) celebrate();
  }

  function celebrate() {
    stage.append(fx.mark(fx.isMilestone(quiz.streak)));
    feedback.classList.add("pop");
    fx.correctSound(quiz.streak);
  }

  function step() {
    saveQuiz();
    if (quiz.phase !== "ask" && quiz.phase !== "feedback") return render();
    update();
    focusField();
  }

  function update() {
    const card = Q.current(quiz);
    const { question: q, answer, from, to } = card;
    showCard(card);
    const asking = quiz.phase === "ask";
    count.textContent = `${quiz.round}周目　${quiz.pos + 1} / ${quiz.queue.length}`;
    bar.max = quiz.queue.length;
    bar.value = quiz.pos + (asking ? 0 : 1);
    question.textContent = q;
    question.lang = from;
    const checking = Boolean(quiz.last?.selfCheck);
    submit.hidden = checking;
    wrong.hidden = !checking;
    fix.textContent = checking ? "合っていた" : "正解にする";
    fix.classList.toggle("primary", checking);
    question.classList.toggle("long", Boolean(card.cloze || card.translation));
    const given = asking ? [] : [quiz.last.input].flat();
    fields.forEach((f, i) => {
      f.value = given[i] ?? "";
      f.classList.toggle("blank-ng", !asking && Boolean(card.cloze) && !quiz.last.ok && !quiz.last.results[i]);
    });
    submit.textContent = asking ? "答える" : "次へ";
    stage.querySelector(".mark")?.remove();
    fix.hidden = asking || quiz.last.ok || !given.join("") ||
      (card.cloze && card.parts.every((t, i) => i % 2 === 0 || Q.parseBlank(t).type !== "input"));
    feedback.className = "feedback" + (asking ? "" : quiz.last.ok ? " ok" : quiz.last.selfCheck ? " check" : " ng");
    feedback.replaceChildren(...(asking ? [] : [
      h("p", { className: "verdict" }, checking ? "模範訳と見比べて採点" : quiz.last.ok ? "正解" : "不正解",
        quiz.last.ok && quiz.streak > 1 && h("span", { className: "streak" }, `${quiz.streak}問連続`)),
      h("p", { className: card.cloze || card.translation ? "correct long" : "correct", lang: to },
        card.cloze ? card.parts.map((t, i) => (i % 2 ? h("u", {}, Q.parseBlank(t).answer) : t)) : answer),
      ...(card.translation && given[0] ? [h("p", { className: "mine" }, `あなたの訳: ${given[0]}`)] : []),
      ...(card.note ? [h("p", { className: "note" }, card.note)] : []),
    ]));
  }

  const form = h("form", {
    className: "quiz",
    onsubmit: (e) => {
      e.preventDefault();
      if (quiz.last?.selfCheck) return;
      // Enterの連打で、正解表示を飛ばしたり次の問題を無記入で答えたりしない
      const tooSoon = Date.now() - changedAt < 300;
      if (quiz.phase === "ask") {
        if (fields.some((f) => f.value.trim()) || !tooSoon) give(); // 無記入は不正解になる
      } else if (!tooSoon) {
        Q.next(quiz);
        changedAt = Date.now();
        step();
      }
    },
  },
    h("div", { className: "quiz-top" }, count,
      h("div", {}, sound, h("button", { type: "button", className: "plain", onclick: leaveQuiz }, "中断"))),
    bar, stage, area, feedback,
    h("div", { className: "actions" }, submit, fix, wrong));

  drawSound();
  update();
  app.replaceChildren(form);
  focusField();
}

function resultView() {
  const done = quiz.phase === "done";
  const { total, correct } = quiz.history.at(-1);
  if (done) fx.finishSound();
  return h("section", { className: "result" },
    done && fx.mark(true),
    h("h2", {}, done ? `${quiz.round}周で全問正解` : `${quiz.round}周目　${correct} / ${total} 正解`),
    done
      ? h("ol", { className: "rounds" }, quiz.history.map((r, i) =>
          h("li", {}, h("span", {}, `${i + 1}周目`), h("span", {}, `${r.correct} / ${r.total}`))))
      : [h("p", {}, "間違えた問題"),
         h("ul", { className: "missed" }, quiz.missed.map((c) =>
           h("li", {}, h("span", { lang: "en" }, Q.plainEn(c)), h("span", { className: "ink" }, c.ja))))],
    done
      ? h("button", { className: "primary", type: "button", onclick: leaveQuiz }, "終わる")
      : h("div", { className: "actions" },
          h("button", {
            className: "primary", type: "button",
            onclick: () => { Q.startNextRound(quiz); saveQuiz(); render(); },
          }, `${quiz.missed.length}問で${quiz.round + 1}周目へ`),
          h("button", { type: "button", onclick: leaveQuiz }, "中断")));
}

// ---- 単語帳 ----

// 1行に「英語, 日本語」。区切りはタブ・カンマ・=。解説つきは「英語 | 日本語 | 解説」
function parseLines(text) {
  const entries = [];
  const bad = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    if (/[|｜]/.test(line)) {
      const [en, ja, ...rest] = line.split(/[|｜]/).map((t) => t.trim());
      // 空欄のある文と和訳の文は、種類の選択にかかわらず熟語にする
      if (en && ja) entries.push({ en, ja, note: rest.join(" | "), ...((Q.hasBlanks(en) || Q.isSentence(en)) && { kind: "idiom" }) });
      else bad.push(line);
      continue;
    }
    const m = line.match(/^([^\t]+)\t(.+)$/) || line.match(/^([^,，=＝]+)[,，=＝](.+)$/);
    if (m && m[1].trim() && m[2].trim()) entries.push({ en: m[1].trim(), ja: m[2].trim() });
    else bad.push(line);
  }
  return { entries, bad };
}

function bookView() {
  const list = h("ul", { className: "items" });
  const total = h("p", { className: "count" });

  function drawList() {
    const word = filter.text.trim().toLowerCase();
    const shown = store.getItems().filter((x) =>
      (filter.kind === "all" || x.kind === filter.kind) &&
      (!word || x.en.toLowerCase().includes(word) || x.ja.toLowerCase().includes(word) || Q.plainEn(x).toLowerCase().includes(word)));
    total.textContent = `${shown.length}件`;
    list.replaceChildren(...shown.map((x) => h("li", {},
      h("button", { type: "button", onclick: () => openEditor(x), "aria-label": `${Q.plainEn(x)}を編集` },
        h("span", { lang: "en" }, Q.isCloze(x) ? Q.splitBlanks(x.en).map((t, i) => (i % 2 ? h("u", {}, Q.parseBlank(t).answer) : t)) : x.en), h("span", { className: "ink" }, x.ja),
        h("small", {}, KINDS[x.kind])))));
  }

  const en = textField("英語", { lang: "en", required: true, enterkeyhint: "next" });
  const ja = textField("日本語", { lang: "ja", required: true, enterkeyhint: "done", placeholder: "複数の意味は「、」で区切る" });
  const note = textField("解説（なくてもよい）", { lang: "ja", enterkeyhint: "done" });
  const clozeHint = h("p", { className: "hint" }, "穴埋めにするときは、英文の空欄を [ ] で囲みます。例: Please [fill] [out] this form.");
  const showIdiomFields = () => { note.hidden = clozeHint.hidden = addKind !== "idiom"; };
  showIdiomFields();
  const noteInput = note.querySelector("input");
  const enInput = en.querySelector("input");
  const jaInput = ja.querySelector("input");
  const addButton = h("button", { className: "primary" }, "追加");
  const kindChoice = () => choice("種類", Object.entries(KINDS), addKind, (v) => { addKind = v; showIdiomFields(); });

  const addForm = h("form", {
    onsubmit: (e) => {
      e.preventDefault();
      const entry = { kind: addKind, en: enInput.value.trim(), ja: jaInput.value.trim(), note: addKind === "idiom" ? noteInput.value.trim() : "" };
      if (!entry.en || !entry.ja) return;
      enInput.focus(); // 続けて追加できるように英語の欄へ戻す
      run(addButton, async () => {
        const n = await store.add([entry]);
        toast(n ? `「${entry.en}」を追加しました` : "すでに登録されています");
        enInput.value = jaInput.value = noteInput.value = "";
        drawList();
      });
    },
  }, kindChoice(), clozeHint, en, ja, note, addButton);

  const area = h("textarea", {
    rows: 6, autocapitalize: "off", spellcheck: false, "aria-label": "まとめて追加する内容",
    placeholder: "achieve, 達成する\ntake care of ~, ～の世話をする",
  });
  const bulkButton = h("button", { type: "button", onclick: () => {
    const { entries, bad } = parseLines(area.value);
    if (!entries.length) return toast("「英語, 日本語」の形で1行に1つ入力してください");
    run(bulkButton, async () => {
      const n = await store.add(entries.map((x) => ({ kind: addKind, ...x })));
      area.value = bad.join("\n");
      toast(`${n}件追加しました` + (bad.length ? `。読み取れない${bad.length}行を残しています` : ""));
      drawList();
    });
  } }, "まとめて追加");

  const leftovers = store.localLeftovers();
  const moveButton = h("button", { type: "button", onclick: () => run(moveButton, async () => {
    const n = await store.moveLocalToCloud();
    toast(`${n}件を同期しました`);
    render();
  }) }, "同期する");

  drawList();
  return h("section", {},
    leftovers.length > 0 && h("div", { className: "notice" },
      h("p", {}, `この端末だけに保存された${leftovers.length}件があります`), moveButton),
    addForm,
    h("details", {}, h("summary", {}, "まとめて追加"),
      h("p", { className: "hint" }, "1行に1つ「英語, 日本語」。表計算からの貼り付けもできます。種類は上の選択が使われます。"),
      h("p", { className: "hint" }, "穴埋めは「[ ]つきの英文 | 日本語文 | 解説」、和訳は「英文 | 訳 | 解説」。自動で熟語に入ります。"),
      h("p", { className: "hint" }, "選択は [*正解 / ほかの選択肢]、並べかえは [語句 > 語句 > 語句] と正しい順に書きます。"),
      area, bulkButton),
    h("div", { className: "list-head" },
      choice("表示", [["all", "すべて"], ...Object.entries(KINDS)], filter.kind, (v) => { filter.kind = v; drawList(); }),
      h("input", { type: "search", placeholder: "検索", "aria-label": "単語帳を検索", value: filter.text,
        oninput: (e) => { filter.text = e.target.value; drawList(); } }),
      total),
    list,
    h("footer", {}, store.isCloud
      ? [h("span", {}, store.getUser().email),
         h("button", { type: "button", className: "plain", onclick: (e) => run(e.currentTarget, async () => { await store.logout(); render(); }) }, "ログアウト")]
      : h("span", {}, "同期は未設定です。単語はこの端末だけに保存されます。")));
}

function openEditor(item) {
  let kind = item.kind;
  const en = textField("英語", { lang: "en", required: true, value: item.en });
  const ja = textField("日本語", { lang: "ja", required: true, value: item.ja });
  const note = textField("解説（なくてもよい）", { lang: "ja", value: item.note ?? "" });
  const save = h("button", { className: "primary" }, "保存");
  const del = h("button", { type: "button", className: "danger", onclick: () => {
    if (!confirm(`「${item.en}」を削除しますか？`)) return;
    run(del, async () => {
      await store.remove(item.id);
      dialog.close();
      toast("削除しました");
    });
  } }, "削除");
  const dialog = h("dialog", { "aria-label": "編集", onclose: () => { dialog.remove(); render(); } },
    h("form", {
      onsubmit: (e) => {
        e.preventDefault();
        const next = { kind, en: en.querySelector("input").value.trim(), ja: ja.querySelector("input").value.trim(), note: note.querySelector("input").value.trim() };
        if (!next.en || !next.ja) return;
        run(save, async () => {
          await store.update(item.id, next);
          dialog.close();
          toast("保存しました");
        });
      },
    }, choice("種類", Object.entries(KINDS), kind, (v) => { kind = v; }), en, ja, note,
      h("div", { className: "actions" }, save,
        h("button", { type: "button", onclick: () => dialog.close() }, "やめる"), del)));
  document.body.append(dialog);
  dialog.showModal();
}

// ---- 起動と同期 ----

async function sync() {
  const before = JSON.stringify(store.getItems());
  try {
    await store.refresh();
  } catch (e) {
    console.error(e);
    return toast("同期できませんでした。前回の内容を表示しています");
  }
  // テスト中・入力中・編集中の画面は作り直さない
  const typing = [...app.querySelectorAll("input[type=text], textarea")].some((i) => i.value);
  if (!quiz && !typing && !document.querySelector("dialog") && before !== JSON.stringify(store.getItems())) render();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") sync();
});

try {
  await store.init();
  render();
  await sync();
} catch (e) {
  console.error(e);
  app.replaceChildren(h("p", { className: "empty" }, "読み込めませんでした。接続を確認して、ページを開き直してください。"));
}

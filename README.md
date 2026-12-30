# englishtest

英単語・熟語を入力式でテストするサイト。スマホでもPCでも使えます。

- 単語 / 熟語、英→日 / 日→英
- 間違えた問題だけで2周目、3周目…と、全問正解するまで周回
- 単語帳の追加・編集・削除、まとめて追加
- Supabaseで端末間を同期（未設定なら端末内に保存）

## 手元で動かす

```sh
python3 -m http.server 8000
```

http://localhost:8000 を開く。テストは `node --test tests.mjs`。

## 同期の設定（Supabase）

1. [Supabase](https://supabase.com/) でプロジェクトを作る
2. SQL Editorで `schema.sql` の中身を実行する
3. Authentication → Users で自分のユーザーを追加する（メールアドレスとパスワード、確認済みにする）
4. Authenticationの設定で新規登録（sign up）を無効にする
5. Project URLとpublishable key（またはanon key）を `config.js` に書いてpushする

`config.js` のキーは公開されても問題ありません。データは `schema.sql` のRow Level Securityで守られ、ログインした本人しか読み書きできません。`secret` / `service_role` キーは書かないでください。

解説欄ができる前に `schema.sql` を実行した場合は、`add-note.sql` も一度実行する。

## 穴埋めの熟語

「まとめて追加」に、1行に1問ずつ次の形で貼り付ける。`[ ]` の中が空欄になる。解説は省略できる。

```
Please [turn] [off] the light. | 電気を消してください。 | turn off A ／ Aを消す
```

選択問題は `[*late / lately]` のように正解に `*` を付け、並べかえは `[may > go out > and > play]` のように正しい順に `>` で区切る。どちらも選択肢や語句を見ながら、答えを入力する。入力の空欄で `/` を使うと、どちらを答えても正解になる。

`[ ]` のない英文（4語以上で `.` `?` `!` で終わる）は和訳問題になり、模範訳と見比べて自分で採点する。

## 公開（GitHub Pages）

リポジトリの Settings → Pages で、Branchを `main`、フォルダを `/ (root)` にして保存する。

## 答え合わせのルール

- 大文字と小文字、全角と半角、ひらがなとカタカナの違いは区別しない
- 日本語は「、」、英語は「/」で区切ると、どれか1つで正解になる
- （ ）の中は省略しても正解。`~` は無視する
- 漢字とかなの違いなどで不正解になったら「正解にする」で直せる
- 無記入のまま答えると不正解になる

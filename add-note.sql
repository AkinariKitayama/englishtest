-- 解説を保存する列を追加する。SupabaseのSQL Editorで一度だけ実行する
alter table public.items add column if not exists note text;

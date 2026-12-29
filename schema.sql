-- SupabaseのSQL Editorに貼り付けて一度だけ実行する

create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('word', 'idiom')),
  en text not null check (en <> ''),
  ja text not null check (ja <> ''),
  note text,
  created_at timestamptz not null default now()
);

create index items_user_id_idx on public.items (user_id);

-- ログインした本人だけが自分の単語を読み書きできる
alter table public.items enable row level security;

create policy "own items" on public.items
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.items from anon;
grant select, insert, update, delete on public.items to authenticated;

import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import { englishKey } from "./quiz.js";

const SDK = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm";
const LOCAL_KEY = "englishtest.items";
const PAGE = 1000; // Supabaseが一度に返す最大行数

export const isCloud = Boolean(SUPABASE_URL && SUPABASE_KEY);

let client = null;
let user = null;
let items = [];

export const getItems = () => items;
export const getUser = () => user;

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch {
    return [];
  }
}

const cacheKey = () => (isCloud ? `englishtest.cache.${user.id}` : LOCAL_KEY);

function setItems(list) {
  items = list;
  localStorage.setItem(cacheKey(), JSON.stringify(items));
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

// randomUUIDはhttps以外では使えないため、ローカル確認用の代替を用意する
const newId = () =>
  crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));

export async function init() {
  if (!isCloud) {
    items = read(LOCAL_KEY);
    return;
  }
  const { createClient } = await import(SDK);
  client = createClient(SUPABASE_URL, SUPABASE_KEY);
  const { session } = check(await client.auth.getSession());
  user = session?.user ?? null;
  if (user) items = read(cacheKey());
}

export async function login(email, password) {
  ({ user } = check(await client.auth.signInWithPassword({ email, password })));
  items = read(cacheKey());
}

export async function logout() {
  await client.auth.signOut({ scope: "local" });
  localStorage.removeItem(cacheKey());
  user = null;
  items = [];
}

// ほかの端末での変更を取り込む
export async function refresh() {
  if (!isCloud || !user) return;
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const rows = check(
      await client.from("items").select("*")
        .order("created_at", { ascending: false }).order("id")
        .range(from, from + PAGE - 1));
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  setItems(all);
}

export const findSame = (en) => items.find((x) => englishKey(x.en) === englishKey(en));

// 同じ英語が登録済みのもの(entriesの中での重複も含む)は弾き、追加した件数と弾いたものを返す
export async function add(entries) {
  await refresh(); // ほかの端末で追加された分とも比べる
  const seen = new Set(items.map((x) => englishKey(x.en)));
  const fresh = [];
  const skipped = [];
  for (const e of entries) {
    const key = englishKey(e.en);
    if (seen.has(key)) {
      skipped.push(e);
      continue;
    }
    seen.add(key);
    fresh.push({
      id: newId(), kind: e.kind, en: e.en, ja: e.ja, created_at: new Date().toISOString(),
      ...(e.note && { note: e.note }),
    });
  }
  if (fresh.length) {
    if (isCloud) check(await client.from("items").insert(fresh));
    setItems([...fresh, ...items]);
  }
  return { added: fresh.length, skipped };
}

export async function update(id, { kind, en, ja, note }) {
  const values = { kind, en, ja };
  if (note || items.find((x) => x.id === id)?.note) values.note = note || null;
  if (isCloud) check(await client.from("items").update(values).eq("id", id));
  setItems(items.map((x) => (x.id === id ? { ...x, ...values } : x)));
}

export async function remove(id) {
  if (isCloud) check(await client.from("items").delete().eq("id", id));
  setItems(items.filter((x) => x.id !== id));
}

// 同期を設定する前にこの端末へ保存していた単語
export const localLeftovers = () => (isCloud ? read(LOCAL_KEY) : []);

export async function moveLocalToCloud() {
  const { added } = await add(localLeftovers());
  localStorage.removeItem(LOCAL_KEY);
  return added;
}

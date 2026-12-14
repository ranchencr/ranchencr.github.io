-- 当我在路上时 · 用户平台的数据库（Supabase / Postgres）
-- 在 Supabase 项目的 SQL Editor 里整段运行即可（可以重复运行）。
-- 设计：照片在手机上压缩后才上传；网站和 app 都只读这些表 + 一个公开读的存储桶。

create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9_-]{2,30}$'),  -- 页面地址：/?u=handle
  name text, title text, line text, about text,
  cols text[] not null default '{}',          -- 自己加的可选栏目，比如 {sounds}
  ideas jsonb default '[]',                   -- 后台里点了“想要”的小人场景建议
  places jsonb default '[]',                  -- 自己新建的地点（名字、坐标、年.月）
  public boolean not null default true,
  updated_at timestamptz not null default now()
);

-- pl = [显示名, 英文, 中文, 经度, 纬度, ISO2, 国家, 人口]（和 places.json 同格式）
create table if not exists photos (
  id text primary key, user_id uuid not null references profiles on delete cascade,
  w int, h int, taken_at timestamptz, hour int, alt real, ft jsonb, pl jsonb, pick boolean default false,
  s_path text not null, m_path text not null, created_at timestamptz default now()
);
create table if not exists words (
  id text primary key, user_id uuid not null references profiles on delete cascade,
  t text, y text, b text, pn text, pl jsonb, updated_at timestamptz default now()
);
create table if not exists sounds (
  id text primary key, user_id uuid not null references profiles on delete cascade,
  t text, y text, pn text, pl jsonb, dur int, path text not null, created_at timestamptz default now()
);
-- App Store 1.2：用户内容要能举报
create table if not exists reports (
  id bigserial primary key, reporter uuid references auth.users, target_user uuid, target_id text, reason text,
  created_at timestamptz default now()
);

alter table profiles add column if not exists ideas jsonb default '[]';
alter table profiles add column if not exists places jsonb default '[]';
alter table profiles enable row level security;
alter table photos  enable row level security;
alter table words   enable row level security;
alter table sounds  enable row level security;
alter table reports enable row level security;

-- 公开页面：任何人可读公开用户的内容；只有本人能写自己的
drop policy if exists "read public profiles" on profiles;
create policy "read public profiles" on profiles for select using (public or auth.uid() = id);
drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles for all using (auth.uid() = id) with check (auth.uid() = id);
do $$ declare t text; begin
  foreach t in array array['photos','words','sounds'] loop
    execute format('drop policy if exists "read public %1$s" on %1$s', t);
    execute format('drop policy if exists "own %1$s" on %1$s', t);
    execute format('create policy "read public %1$s" on %1$s for select using (exists (select 1 from profiles p where p.id = user_id and (p.public or p.id = auth.uid())))', t);
    execute format('create policy "own %1$s" on %1$s for all using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop; end $$;
drop policy if exists "anyone signed in can report" on reports;
create policy "anyone signed in can report" on reports for insert with check (auth.uid() = reporter);

-- 表的访问权限（行级规则在上面）
grant usage on schema public to anon, authenticated;
grant select on profiles, photos, words, sounds to anon, authenticated;
grant insert, update, delete on profiles, photos, words, sounds to authenticated;
grant insert on reports to authenticated;
grant usage on sequence reports_id_seq to authenticated;

-- 存储桶：media/<user_id>/...，公开读，只能写自己的文件夹
insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict do nothing;
drop policy if exists "media read" on storage.objects;
create policy "media read" on storage.objects for select using (bucket_id = 'media');
drop policy if exists "media write own" on storage.objects;
create policy "media write own" on storage.objects for insert with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "media update own" on storage.objects;
create policy "media update own" on storage.objects for update using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "media delete own" on storage.objects;
create policy "media delete own" on storage.objects for delete using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- App Store 5.1.1(v)：app 里要能删除账号。客户端先删自己 media/ 里的文件，再调这个函数。
create or replace function delete_me() returns void language sql security definer set search_path = public, auth as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function delete_me() from public; grant execute on function delete_me() to authenticated;

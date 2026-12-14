-- 当我在路上时 · Pro 权限（原型，还没在 Supabase 上运行）
-- 在 schema.sql 之后运行；可以重复运行。
-- 思路：权限只看一张 entitlements 表。谁付的钱、从哪里付（网页 Paddle / App Store / 手动赠送）
-- 都写进这张表，网站和 app 只问一句 my_plan()。用户自己不能改这张表，只有收款回调（service role）能写。

create table if not exists plans (
  id text primary key,                 -- free / pro
  name text not null,
  limits jsonb not null                -- 各项额度，前端和数据库都按这里判断
);
insert into plans (id, name, limits) values
  ('free', '免费', '{"storage_mb": 500,   "extra_cols": 0,  "scenes": "base", "custom_domain": false, "show_badge": true,  "book_discount": 0}'),
  ('pro',  'Pro',  '{"storage_mb": 20000, "extra_cols": 99, "scenes": "all",  "custom_domain": true,  "show_badge": false, "book_discount": 10}')
on conflict (id) do update set name = excluded.name, limits = excluded.limits;

create table if not exists entitlements (
  user_id uuid primary key references auth.users on delete cascade,
  plan text not null references plans default 'free',
  source text not null default 'manual' check (source in ('manual','gift','paddle','apple')),
  external_id text,                    -- Paddle subscription id 或 Apple originalTransactionId
  status text not null default 'active' check (status in ('active','trialing','past_due','canceled')),
  current_period_end timestamptz,      -- 到期时间；null = 永久（赠送、早期用户）
  updated_at timestamptz not null default now()
);
create unique index if not exists entitlements_external on entitlements (source, external_id) where external_id is not null;

-- 自定义域名：Pro 用户把 travel.example.com 指到平台，平台按域名找到 handle
create table if not exists domains (
  host text primary key check (host ~ '^[a-z0-9.-]+$'),
  user_id uuid not null references auth.users on delete cascade,
  verified boolean not null default false,
  created_at timestamptz default now()
);

alter table plans enable row level security;
alter table entitlements enable row level security;
alter table domains enable row level security;
drop policy if exists "read plans" on plans;
create policy "read plans" on plans for select using (true);
drop policy if exists "read own entitlement" on entitlements;
create policy "read own entitlement" on entitlements for select using (auth.uid() = user_id);
drop policy if exists "read verified domains" on domains;
create policy "read verified domains" on domains for select using (verified or auth.uid() = user_id);
drop policy if exists "add own domain" on domains;
create policy "add own domain" on domains for insert with check (auth.uid() = user_id and not verified);
grant select on plans, domains to anon, authenticated;
grant select on entitlements to authenticated;
grant insert on domains to authenticated;
-- entitlements 没有给 authenticated 写权限：只有 service role（收款回调、后台）能写。

-- 某个用户现在有效的套餐（过期、取消都退回 free）
create or replace function plan_of(uid uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select e.plan from entitlements e
    where e.user_id = uid and e.status in ('active','trialing','past_due')
      and (e.current_period_end is null or e.current_period_end > now() - interval '3 days')  -- 续费失败留 3 天宽限
  ), 'free');
$$;

-- 已用存储（MB），按 media/<user_id>/ 下的文件算
create or replace function storage_used_mb(uid uuid) returns numeric language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((metadata->>'size')::bigint), 0) / 1048576.0
  from storage.objects where bucket_id = 'media' and (storage.foldername(name))[1] = uid::text;
$$;

-- 前端只调这一个：返回 {plan, limits, used_mb, until}
create or replace function my_plan() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'plan', p.id, 'name', p.name, 'limits', p.limits,
    'used_mb', round(storage_used_mb(auth.uid()), 1),
    'until', (select current_period_end from entitlements where user_id = auth.uid()))
  from plans p where p.id = plan_of(auth.uid());
$$;
revoke all on function plan_of(uuid), storage_used_mb(uuid) from public;
grant execute on function my_plan() to authenticated;

-- 存储额度真正生效（要启用时把 schema.sql 里的 "media write own" 换成这条）
-- drop policy if exists "media write own" on storage.objects;
-- create policy "media write own" on storage.objects for insert with check (
--   bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text
--   and storage_used_mb(auth.uid()) < ((select limits->>'storage_mb' from plans where id = plan_of(auth.uid())))::numeric);

-- 手动给某人开 Pro（早期用户、朋友、合作）：
-- insert into entitlements (user_id, plan, source) values ('<user uuid>', 'pro', 'gift')
--   on conflict (user_id) do update set plan = 'pro', source = 'gift', status = 'active', current_period_end = null, updated_at = now();

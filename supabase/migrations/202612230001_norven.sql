create table public.norven_backups (
  owner uuid not null references auth.users(id) on delete cascade,
  kind text not null check(kind in ('mobile','desktop')),
  revision uuid not null,
  saved_at timestamptz not null default now(),
  primary key(owner,kind)
);
alter table public.norven_backups enable row level security;
revoke all on public.norven_backups from anon, authenticated;
grant select,insert,update on public.norven_backups to authenticated;
create policy own_backups on public.norven_backups for all to authenticated
using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit)
values ('norven-private','norven-private',false,47185920);
create policy norven_read on storage.objects for select to authenticated
using (bucket_id='norven-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy norven_write on storage.objects for insert to authenticated
with check (bucket_id='norven-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy norven_remove on storage.objects for delete to authenticated
using (bucket_id='norven-private' and (storage.foldername(name))[1]=(select auth.uid())::text);

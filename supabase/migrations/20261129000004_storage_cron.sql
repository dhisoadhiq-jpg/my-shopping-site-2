-- Storage buckets, storage policies and scheduled jobs.

-- ---------------------------------------------------------------------------
-- Buckets. Only the server (secret key) writes files; it checks permissions
-- first and re-encodes every file.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('products', 'products', true, 5242880, array['image/webp']),
  ('slips', 'slips', false, 5242880, array['image/webp', 'application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Staff with the slip permission can create short-lived signed links.
-- No insert/update/delete policies: browsers can never write to storage.
drop policy if exists "slips: staff read" on storage.objects;
create policy "slips: staff read" on storage.objects for select to authenticated
  using (bucket_id = 'slips' and (select public.has_permission('orders.slips')));

-- ---------------------------------------------------------------------------
-- Scheduled jobs (pg_cron). Turn on pg_cron under Database > Extensions if
-- this part fails, then run this file again.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('fihaara-expire-unpaid', 'fihaara-prune-rate-limits');
end;
$$;

-- Every hour: reject unpaid orders past their deadline and release stock.
select cron.schedule('fihaara-expire-unpaid', '7 * * * *', $$select public.expire_unpaid_orders()$$);
-- Every night: clear old rate-limit counters.
select cron.schedule('fihaara-prune-rate-limits', '17 3 * * *', $$select public.prune_rate_limits()$$);

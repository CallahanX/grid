-- Güvenlik düzeltmeleri. Her bölüm test/security.test.ts içinde saldırı olarak denenir.

-- 1. Setup satırları yalnızca metin olabilir; başka türler sayfaları ve moderatör panelini çökertiyordu.
create function valid_setup(s jsonb) returns boolean language sql immutable set search_path = '' as $$
  select not exists (
    select 1 from jsonb_each(s) g, jsonb_array_elements(case when jsonb_typeof(g.value) = 'array' then g.value else '[null]' end) x
    where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 600) $$;
alter table exhibits add constraint setup_metin check (valid_setup(setup)), add constraint etiket_sayisi check (cardinality(tags) <= 9);

-- 2. Moderatör yalnızca ekranında gördüğü hâli onaylar. p_seen: panelde görünen serginin submitted_at değeri.
drop function review_exhibit(bigint, boolean, text);
create function review_exhibit(p_id bigint, p_approve boolean, p_reason text default null, p_seen timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.exhibits;
begin
  perform public.require_moderator();
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'Ret sebebi seçmelisin.'; end if;
  select * into e from public.exhibits where id = p_id and status = 'pending' for update;
  if e.id is null then raise exception 'Bu sergi artık onay beklemiyor.'; end if;
  if p_seen is distinct from e.submitted_at then raise exception 'Sahibi bu sergiyi az önce değiştirdi. Yeni hâlini incele.'; end if;
  update public.exhibits set status = case when p_approve then 'approved' else 'rejected' end::public.exhibit_status,
    reject_reason = case when p_approve then null else p_reason end,
    published_at = case when p_approve then coalesce(published_at, now()) else published_at end
  where id = p_id;
  insert into public.notifications (user_id, body, exhibit_id) values (e.owner_id,
    case when p_approve then 'Sergin onaylandı ve yayına girdi.' else 'Sergin reddedildi. Sebep: ' || p_reason end, e.id);
end $$;

-- 3. Bir hesap bir aracın puanını 30 günde net 60 puandan fazla değiştiremez; fazlası kaydedilir ama puana katılmaz.
create or replace function cast_vote(p_winner bigint, p_loser bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  w public.exhibits; l public.exhibits;
  d int; odd boolean; wins int; total int; net_w int; net_l int;
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  if (select count(*) from public.votes where voter_id = uid and created_at > now() - interval '1 minute') >= 30
    or (select count(*) from public.votes where voter_id = uid and created_at > now() - interval '1 day') >= 600
    then raise exception 'Çok hızlı oy veriyorsun. Biraz ara ver.'; end if;
  -- Kilitler hep küçük numaradan başlar; aynı anda gelen iki oy birbirini kilitlemez.
  perform 1 from public.exhibits where id in (p_winner, p_loser) order by id for update;
  select * into w from public.exhibits where id = p_winner and status = 'approved';
  select * into l from public.exhibits where id = p_loser and status = 'approved';
  if w.id is null or l.id is null or w.id = l.id then raise exception 'Bu eşleşme artık yayında değil.'; end if;
  if uid in (w.owner_id, l.owner_id) then raise exception 'Kendi aracının olduğu düelloda oy veremezsin.'; end if;

  d := round(24 * (1 - 1 / (1 + power(10::numeric, (l.rating - w.rating) / 400.0))));
  select coalesce(sum(case p_winner when winner_id then delta when loser_id then -delta end), 0),
         coalesce(sum(case p_loser when winner_id then delta when loser_id then -delta end), 0)
    into net_w, net_l from public.votes where voter_id = uid and created_at > now() - interval '30 days';
  -- Bir günde aynı araca 10. kez oy veren hesabın oyu da puana katılmaz.
  odd := net_w + d > 60 or net_l - d < -60
    or (select count(*) from public.votes where voter_id = uid and winner_id = p_winner and created_at > now() - interval '1 day') >= 9;
  if odd then d := 0; end if;
  begin
    insert into public.votes (voter_id, winner_id, loser_id, delta, suspicious) values (uid, p_winner, p_loser, d, odd);
  exception when unique_violation then raise exception 'Bu eşleşmeye zaten oy verdin.'; end;
  if not odd then
    update public.exhibits set rating = rating + d, vote_count = vote_count + 1, win_count = win_count + 1 where id = p_winner;
    update public.exhibits set rating = rating - d, vote_count = vote_count + 1 where id = p_loser;
  end if;
  select count(*) filter (where winner_id = p_winner), count(*) into wins, total from public.votes
    where low_id = least(p_winner, p_loser) and high_id = greatest(p_winner, p_loser) and not suspicious;
  return jsonb_build_object('percent', case when total = 0 then 50 else round(100.0 * wins / total) end, 'total', total, 'delta', d,
    'winner_rating', w.rating + d, 'loser_rating', l.rating - d);
end $$;

-- 4. Hesap silinince verdiği oyların puanı da geri alınır; silip yeniden açarak tekrar oy vermek işe yaramaz.
create function undo_votes() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(old.id::text, 0));
  perform 1 from public.exhibits where id in (select unnest(array[winner_id, loser_id]) from public.votes where voter_id = old.id) order by id for update;
  update public.exhibits e set rating = e.rating - v.net, vote_count = e.vote_count - v.votes, win_count = e.win_count - v.wins
  from (select x.id, sum(x.net) as net, count(*) as votes, sum(x.win) as wins
        from public.votes, lateral (values (winner_id, delta, 1), (loser_id, -delta, 0)) x(id, net, win)
        where voter_id = old.id and not suspicious group by x.id) v
  where e.id = v.id;
  return old;
end $$;
create trigger on_profile_delete before delete on profiles for each row execute function undo_votes();

-- 5. Moderatörün kaldırdığı serginin fotoğrafları herkese kapalı depoya taşınır.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hidden-photos', 'hidden-photos', false, 4194304, array['image/jpeg', 'image/webp']);
create function is_hidden_photo(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_moderator() and exists (select 1 from public.exhibit_photos f join public.exhibits e on e.id = f.exhibit_id
    where p_name in (f.path, f.thumb) and e.status = 'hidden') $$;
create policy "moderatör kaldırılanı görür" on storage.objects for select to authenticated
  using (bucket_id in ('photos', 'hidden-photos') and public.is_hidden_photo(name));
create policy "moderatör kaldırılanı taşır" on storage.objects for update to authenticated
  using (bucket_id in ('photos', 'hidden-photos') and public.is_hidden_photo(name))
  with check (bucket_id in ('photos', 'hidden-photos') and public.is_hidden_photo(name));
create policy "kaldırılan kendi dosyasını görür" on storage.objects for select to authenticated
  using (bucket_id = 'hidden-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "kaldırılan kendi dosyasını siler" on storage.objects for delete to authenticated
  using (bucket_id = 'hidden-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.exhibit_photos f where name in (f.path, f.thumb)));
create or replace function my_file_count() returns bigint language sql stable security definer set search_path = '' as
$$ select count(*) from storage.objects where bucket_id in ('photos', 'hidden-photos') and name like (select auth.uid())::text || '/%' $$;
-- Dosyaları yalnızca depo servisi silebilir; hesap, dosyaları duruyorken silinip arkada fotoğraf bırakmasın.
create or replace function delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_user();
  if public.my_file_count() > 0 then raise exception 'Fotoğrafların silinemedi, hesabın duruyor. Yeniden dene.'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- 6. Hız sınırları. IP adresi saklanmaz; rastgele bir tuzla özetlenir ve kayıt bir gün sonra silinir.
create table rate_salt (salt text not null);
insert into rate_salt values (gen_random_uuid()::text || gen_random_uuid()::text);
create table rate_hits (key text not null, slot timestamptz not null, n int not null default 1, primary key (key, slot));
alter table rate_salt enable row level security;
alter table rate_hits enable row level security;
revoke all on rate_salt, rate_hits from anon, authenticated;
create function within_limit(p_kind text, p_unit text, p_max int) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  who text := coalesce(auth.uid()::text, h->>'cf-connecting-ip', trim(split_part(h->>'x-forwarded-for', ',', 1)), 'bilinmiyor');
  c int;
begin
  insert into public.rate_hits as r (key, slot)
    values (encode(sha256(convert_to((select salt from public.rate_salt limit 1) || p_kind || '|' || who, 'UTF8')), 'hex'), date_trunc(p_unit, now()))
    on conflict (key, slot) do update set n = r.n + 1 where r.n <= p_max returning n into c;
  if random() < 0.01 then delete from public.rate_hits where slot < now() - interval '1 day'; end if;
  return coalesce(c <= p_max, false);
end $$;
-- Mobil hatlarda çok kişi aynı IP'yi paylaşır; sınır bu yüzden 1 değil, sergi başına saatte 20.
create or replace function add_view(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.exhibits where id = p_id and status = 'approved') and public.within_limit('inceleme|' || p_id, 'hour', 20)
    then update public.exhibits set view_count = view_count + 1 where id = p_id; end if;
end $$;
create or replace function report_exhibit(p_id bigint, p_reason text, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.exhibits where id = p_id and status = 'approved') then raise exception 'Bu sergi yayında değil.'; end if;
  if auth.uid() is null and (not public.within_limit('rapor', 'hour', 5)
      or (select count(*) from public.reports where reporter_id is null and created_at > now() - interval '1 hour') >= 200)
    then raise exception 'Şu an çok fazla bildirim var. Giriş yaparak bildirebilirsin.'; end if;
  insert into public.reports (exhibit_id, reporter_id, reason, note) values (p_id, auth.uid(), p_reason, left(coalesce(p_note, ''), 500))
    on conflict (exhibit_id, reporter_id) where open do update set reason = excluded.reason, note = excluded.note;
end $$;

-- 7. Üyeler GRID ekibi gibi görünen ad alamaz.
create function guard_names() returns trigger language plpgsql set search_path = '' as $$
declare n text;
begin
  if auth.uid() is null or public.is_moderator() then return new; end if;
  foreach n in array array[case when new.username is distinct from old.username then new.username end, case when new.display_name is distinct from old.display_name then new.display_name end] loop
    if regexp_replace(public.normalize_tr(n), '[^a-z0-9]', '', 'g') ~ '^(grid|admin|yonetici|resmi)|moderator'
      then raise exception 'Bu ad GRID ekibine ayrıldı. Başka bir ad seç.'; end if;
  end loop;
  return new;
end $$;
create trigger on_name_change before update of username, display_name on profiles for each row execute function guard_names();

revoke execute on function valid_setup(jsonb), undo_votes(), is_hidden_photo(text), within_limit(text, text, int), guard_names(),
  review_exhibit(bigint, boolean, text, timestamptz) from public, anon, authenticated;
grant execute on function is_hidden_photo(text), review_exhibit(bigint, boolean, text, timestamptz) to authenticated;

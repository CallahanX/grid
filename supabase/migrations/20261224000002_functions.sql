-- Yazma işlemleri. Hepsi giriş, sahiplik ve yetkiyi kendi içinde denetler.

create function require_user() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Bunun için giriş yapmalısın.' using errcode = 'P0001'; end if;
  return auth.uid();
end $$;

create function require_moderator() returns void language plpgsql stable set search_path = '' as $$
begin
  if not public.is_moderator() then raise exception 'Bu işlem yalnızca moderatörlere açık.' using errcode = 'P0001'; end if;
end $$;

-- Sergi gönderme ve düzenleme. Her değişiklik yeniden onaya düşer; puan ve oylar korunur.
create function submit_exhibit(p jsonb, p_photos jsonb, p_id bigint default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  eid bigint;
  photo_count int := jsonb_array_length(p_photos);
  allowed text[] := array['Air Süspansiyon','Coilover','Jant','Bodykit','Kaplama / Boya','Egzoz','Yazılım / Stage','Ses Sistemi','İç Tasarım'];
  groups text[] := array['Dış Görünüm','Süspansiyon & Jant','Motor & Yazılım','İç Mekan','Ses Sistemi'];
  t text[] := array(select jsonb_array_elements_text(coalesce(p->'tags', '[]')));
  s jsonb := coalesce(p->'setup', '{}');
begin
  if (p->>'declared')::boolean is not true then raise exception 'Plaka ve sahiplik beyanını onaylamalısın.'; end if;
  if photo_count not between 3 and 5 then raise exception '3 ile 5 arasında fotoğraf eklemelisin.'; end if;
  if (p->>'year')::int > extract(year from now()) + 1 then raise exception 'Yılı kontrol et.'; end if;
  if not t <@ allowed then raise exception 'Bilinmeyen setup etiketi.'; end if;
  if jsonb_typeof(s) <> 'object' or length(s::text) > 4000 or exists (select 1 from jsonb_each(s) x where x.key <> all (groups) or jsonb_typeof(x.value) <> 'array')
    then raise exception 'Setup listesi geçersiz.'; end if;
  if (select count(distinct n) from jsonb_array_elements(p_photos) x, unnest(array[x->>'path', x->>'thumb']) n
      join storage.objects o on o.bucket_id = 'photos' and o.name = n
      where n like uid::text || '/%') <> photo_count * 2
    then raise exception 'Fotoğraflar yüklenemedi, yeniden dene.'; end if;

  if p_id is null then
    if (select count(*) from public.exhibits where owner_id = uid and status = 'pending') >= 5
      then raise exception 'Onay bekleyen 5 sergin var. Önce onların sonucunu bekle.'; end if;
    insert into public.exhibits (owner_id, catalog_id, custom_model, concept, location_id, year, engine, fuel, color, nickname, story, tags, setup)
    values (uid, (p->>'catalog_id')::int, nullif(trim(p->>'custom_model'), ''), (p->>'concept')::public.exhibit_concept, (p->>'location_id')::int,
      (p->>'year')::int, trim(p->>'engine'), p->>'fuel', trim(p->>'color'), trim(coalesce(p->>'nickname', '')), trim(coalesce(p->>'story', '')), t, s)
    returning id into eid;
  else
    update public.exhibits set catalog_id = (p->>'catalog_id')::int, custom_model = nullif(trim(p->>'custom_model'), ''),
      concept = (p->>'concept')::public.exhibit_concept, location_id = (p->>'location_id')::int, year = (p->>'year')::int,
      engine = trim(p->>'engine'), fuel = p->>'fuel', color = trim(p->>'color'), nickname = trim(coalesce(p->>'nickname', '')),
      story = trim(coalesce(p->>'story', '')), tags = t, setup = s, status = 'pending', reject_reason = null, submitted_at = now()
    where id = p_id and owner_id = uid and status <> 'hidden' returning id into eid;
    if eid is null then raise exception 'Bu sergiyi düzenleyemezsin.'; end if;
    delete from public.exhibit_photos where exhibit_id = eid;
  end if;

  insert into public.exhibit_photos (exhibit_id, path, thumb, angle, position)
  select eid, x.v->>'path', x.v->>'thumb', left(coalesce(x.v->>'angle', 'Dış'), 20), x.i::int - 1 from jsonb_array_elements(p_photos) with ordinality x(v, i);
  insert into public.notifications (user_id, body, exhibit_id)
  select id, 'Onay bekleyen yeni sergi var.', eid from public.profiles where role = 'moderator' and id <> uid;
  return eid;
end $$;

create function withdraw_exhibit(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.exhibits set status = 'withdrawn' where id = p_id and owner_id = public.require_user() and status <> 'hidden';
  if not found then raise exception 'Bu sergiyi yayından kaldıramazsın.'; end if;
end $$;

-- Silinen serginin fotoğraf yollarını döner; istemci dosyaları depodan kaldırır.
create function delete_exhibit(p_id bigint) returns text[] language plpgsql security definer set search_path = '' as $$
declare paths text[];
begin
  select array_agg(n) into paths from public.exhibit_photos f join public.exhibits e on e.id = f.exhibit_id, unnest(array[f.path, f.thumb]) n
    where e.id = p_id and e.owner_id = public.require_user();
  delete from public.exhibits where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'Bu sergiyi silemezsin.'; end if;
  return coalesce(paths, '{}');
end $$;

create function delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
begin delete from auth.users where id = public.require_user(); end $$;

-- Düello eşleştirme: en adil havuzdan başlar, eşleşme kalmadıkça genişler.
create function next_duel(p_seen text[] default '{}') returns table (a_id bigint, b_id bigint, pool text)
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  names text[] := array['Aynı model, aynı ilçe','Aynı model','Aynı konsept, aynı ilçe','Aynı konsept','Aynı ilçe, yakın puan','Şehir geneli'];
begin
  for i in 1..6 loop
    return query
      with c as (
        select e.id, e.catalog_id, e.custom_model, e.concept, e.rating, l.city, l.district from public.exhibits e
        join public.locations l on l.id = e.location_id where e.status = 'approved' and e.owner_id is distinct from uid
      ), s as (select * from c order by random() limit 80)
      select s.id, c.id, names[i] from s join c on c.id <> s.id and c.city = s.city
      where case i
          when 1 then c.catalog_id = s.catalog_id and c.custom_model is not distinct from s.custom_model and c.district = s.district
          when 2 then c.catalog_id = s.catalog_id and c.custom_model is not distinct from s.custom_model
          when 3 then c.concept = s.concept and c.district = s.district
          when 4 then c.concept = s.concept
          when 5 then c.district = s.district and abs(c.rating - s.rating) < 130
          else true end
        and least(s.id, c.id) || '-' || greatest(s.id, c.id) <> all (p_seen)
        and (uid is null or not exists (select 1 from public.votes v where v.voter_id = uid and v.low_id = least(s.id, c.id) and v.high_id = greatest(s.id, c.id)))
      order by random() limit 1;
    if found then return; end if;
  end loop;
end $$;

-- Oy: giriş, tekrar, hız ve kendi aracına oy denetlenir; puan ELO ile değişir.
create function cast_vote(p_winner bigint, p_loser bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  w public.exhibits; l public.exhibits;
  d int; odd boolean; wins int; total int;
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

  -- Bir günde aynı araca 10. kez oy veren hesabın oyu işaretlenir ve puana katılmaz.
  odd := (select count(*) from public.votes where voter_id = uid and winner_id = p_winner and created_at > now() - interval '1 day') >= 9;
  d := case when odd then 0 else round(24 * (1 - 1 / (1 + power(10::numeric, (l.rating - w.rating) / 400.0)))) end;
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

-- Bir eşleşmenin oy dağılımı; henüz giriş yapmamış ziyaretçiye sonuç göstermek için.
create function duel_share(p_a bigint, p_b bigint) returns table (a_votes int, b_votes int) language sql stable security definer set search_path = '' as $$
  select (count(*) filter (where winner_id = p_a))::int, (count(*) filter (where winner_id = p_b))::int
  from public.votes where low_id = least(p_a, p_b) and high_id = greatest(p_a, p_b) and not suspicious $$;

create function add_view(p_id bigint) returns void language sql security definer set search_path = '' as
$$ update public.exhibits set view_count = view_count + 1 where id = p_id and status = 'approved' $$;

-- Rapor ziyaretçilere de açık: plakası görünen kişinin hesabı olmayabilir.
create function report_exhibit(p_id bigint, p_reason text, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.exhibits where id = p_id and status = 'approved') then raise exception 'Bu sergi yayında değil.'; end if;
  if auth.uid() is null and (select count(*) from public.reports where reporter_id is null and created_at > now() - interval '1 hour') >= 40
    then raise exception 'Şu an çok fazla bildirim var. Giriş yaparak bildirebilirsin.'; end if;
  insert into public.reports (exhibit_id, reporter_id, reason, note) values (p_id, auth.uid(), p_reason, left(coalesce(p_note, ''), 500))
    on conflict (exhibit_id, reporter_id) where open do update set reason = excluded.reason, note = excluded.note;
end $$;

create function start_verification() returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); ig text; c text;
begin
  select instagram into ig from public.profiles where id = uid;
  if ig is null then raise exception 'Önce profiline Instagram adını ekle.'; end if;
  insert into public.verification_requests (user_id, instagram, code)
    values (uid, ig, 'GRID-' || (1000 + (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))::bit(28)::int % 9000)))
    on conflict (user_id) do update set instagram = excluded.instagram, status = 'draft', updated_at = now(),
      code = case when public.verification_requests.status = 'draft' then public.verification_requests.code else excluded.code end
      where public.verification_requests.status in ('draft', 'rejected');
  select code into c from public.verification_requests where user_id = uid;
  return c;
end $$;

create function send_verification() returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.verification_requests set status = 'pending', updated_at = now() where user_id = public.require_user() and status = 'draft';
  if not found then raise exception 'Önce kod almalısın.'; end if;
end $$;

-- Moderatör işlemleri
create function review_exhibit(p_id bigint, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.exhibits;
begin
  perform public.require_moderator();
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'Ret sebebi seçmelisin.'; end if;
  update public.exhibits set status = case when p_approve then 'approved' else 'rejected' end::public.exhibit_status,
    reject_reason = case when p_approve then null else p_reason end,
    published_at = case when p_approve then coalesce(published_at, now()) else published_at end
  where id = p_id and status = 'pending' returning * into e;
  if e.id is null then raise exception 'Bu sergi artık onay beklemiyor.'; end if;
  insert into public.notifications (user_id, body, exhibit_id) values (e.owner_id,
    case when p_approve then 'Sergin onaylandı ve yayına girdi.' else 'Sergin reddedildi. Sebep: ' || p_reason end, e.id);
end $$;

create function review_verification(p_id bigint, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.verification_requests;
begin
  perform public.require_moderator();
  update public.verification_requests set status = case when p_approve then 'approved' else 'rejected' end::public.request_status, updated_at = now()
    where id = p_id and status = 'pending' returning * into r;
  if r.id is null then raise exception 'Bu talep artık beklemiyor.'; end if;
  update public.profiles set verified = p_approve where id = r.user_id;
  insert into public.notifications (user_id, body) values (r.user_id,
    case when p_approve then 'Onaylı Garaj rozetin tanımlandı.' else 'Instagram doğrulaman onaylanmadı. Kodun biyografinde olduğundan emin olup yeniden dene.' end);
end $$;

create function set_exhibit_hidden(p_id bigint, p_hidden boolean, p_reason text default 'Kurallara aykırı içerik') returns void
language plpgsql security definer set search_path = '' as $$
declare e public.exhibits;
begin
  perform public.require_moderator();
  update public.exhibits set status = case when p_hidden then 'hidden' else 'approved' end::public.exhibit_status, reject_reason = case when p_hidden then p_reason end
    where id = p_id and status = case when p_hidden then 'approved' else 'hidden' end::public.exhibit_status returning * into e;
  if e.id is null then raise exception 'Serginin durumu değişmiş, sayfayı yenile.'; end if;
  if p_hidden then update public.reports set open = false where exhibit_id = p_id; end if;
  insert into public.notifications (user_id, body, exhibit_id) values (e.owner_id,
    case when p_hidden then 'Sergin yayından kaldırıldı. Sebep: ' || p_reason else 'Sergin yeniden yayında.' end, e.id);
end $$;

create function close_report(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.require_moderator(); update public.reports set open = false where id = p_id; end $$;

create function admin_stats() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  return jsonb_build_object(
    'approved', (select count(*) from public.exhibits where status = 'approved'),
    'pending', (select count(*) from public.exhibits where status = 'pending'),
    'members', (select count(*) from public.profiles),
    'votes', (select count(*) from public.votes),
    'votes_today', (select count(*) from public.votes where created_at > now() - interval '1 day'),
    'suspicious', (select count(*) from public.votes where suspicious),
    'districts', (select coalesce(jsonb_agg(x), '[]') from (select l.district as name, count(*) as n from public.exhibits e join public.locations l on l.id = e.location_id where e.status = 'approved' group by 1 order by 2 desc limit 6) x),
    'areas', (select coalesce(jsonb_agg(x), '[]') from (select l.area || ' (' || l.district || ')' as name, count(*) as n from public.exhibits e join public.locations l on l.id = e.location_id where e.status = 'approved' group by 1 order by 2 desc limit 6) x),
    'concepts', (select coalesce(jsonb_agg(x), '[]') from (select concept as name, count(*) as n from public.exhibits where status = 'approved' group by 1 order by 2 desc) x));
end $$;

create function my_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.profiles where id = (select auth.uid()) $$;

-- Yeni işlevler varsayılan olarak herkese kapalıdır; açılanlar bunlar.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function is_moderator(), normalize_tr(text), next_duel(text[]), duel_share(bigint, bigint), add_view(bigint), report_exhibit(bigint, text, text) to anon, authenticated;
grant execute on function submit_exhibit(jsonb, jsonb, bigint), withdraw_exhibit(bigint), delete_exhibit(bigint), delete_my_account(), cast_vote(bigint, bigint),
  start_verification(), send_verification(), review_exhibit(bigint, boolean, text), review_verification(bigint, boolean),
  set_exhibit_hidden(bigint, boolean, text), close_report(bigint), admin_stats(), my_role(), my_file_count() to authenticated;

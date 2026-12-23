-- GRID veritabanı: tablolar, görünürlük kuralları (RLS) ve yardımcılar.
-- İlke: istemci yalnızca okuyabilir; durum, puan ve oy değişiklikleri ikinci dosyadaki işlevlerden geçer.

create type exhibit_status as enum ('pending', 'approved', 'rejected', 'hidden', 'withdrawn');
create type request_status as enum ('draft', 'pending', 'approved', 'rejected');
create type exhibit_concept as enum ('Stance / Basık', 'JDM / Asya', 'Alman', 'Yerli / Tofaş', 'Klasik', 'Ses Sistemi', 'Stok & Temiz');

-- Türkçe karakterlerden bağımsız arama. İstemcideki normalize() ile aynı sonucu vermeli.
create function normalize_tr(t text) returns text language sql immutable parallel safe set search_path = '' as
$$ select lower(translate(coalesce(t, ''), 'İIıŞşĞğÜüÖöÇçÂâ', 'iiissgguuooccaa')) $$;

create table locations (
  id int generated always as identity primary key,
  city text not null,
  district text not null,
  area text not null,
  unique (city, district, area)
);

create table catalog (
  id int generated always as identity primary key,
  type text not null,
  brand text not null,
  series text not null,
  model text not null,
  unique (type, brand, series, model)
);

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9._]{2,23}$'),
  display_name text not null default '' check (char_length(display_name) <= 40),
  location_id int references locations,
  instagram text check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  verified boolean not null default false,
  role text not null default 'member' check (role in ('member', 'moderator')),
  created_at timestamptz not null default now()
);

create table exhibits (
  id bigint generated always as identity primary key,
  owner_id uuid not null references profiles on delete cascade,
  catalog_id int not null references catalog,
  custom_model text check (char_length(custom_model) between 2 and 40),
  concept exhibit_concept not null,
  location_id int not null references locations,
  year int not null check (year between 1900 and 2100),
  engine text not null check (char_length(engine) between 1 and 30),
  fuel text not null check (fuel in ('Benzin', 'Dizel', 'Benzin + LPG', 'Hibrit', 'Elektrik')),
  color text not null check (char_length(color) between 2 and 24),
  nickname text not null default '' check (char_length(nickname) <= 40),
  story text not null default '' check (char_length(story) <= 1500),
  tags text[] not null default '{}',
  setup jsonb not null default '{}',
  status exhibit_status not null default 'pending',
  reject_reason text,
  rating int not null default 1000,
  vote_count int not null default 0,
  win_count int not null default 0,
  view_count int not null default 0,
  submitted_at timestamptz not null default now(),
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create index on exhibits (status, rating desc);
create index on exhibits (owner_id);
create index on exhibits (location_id) where status = 'approved';
create index on exhibits (catalog_id) where status = 'approved';

create table exhibit_photos (
  id bigint generated always as identity primary key,
  exhibit_id bigint not null references exhibits on delete cascade,
  path text not null unique,
  thumb text not null unique,
  angle text not null default 'Dış',
  position int not null,
  unique (exhibit_id, position)
);

create table votes (
  id bigint generated always as identity primary key,
  voter_id uuid not null references profiles on delete cascade,
  winner_id bigint not null references exhibits on delete cascade,
  loser_id bigint not null references exhibits on delete cascade,
  low_id bigint generated always as (least(winner_id, loser_id)) stored,
  high_id bigint generated always as (greatest(winner_id, loser_id)) stored,
  delta int not null default 0,
  suspicious boolean not null default false,
  created_at timestamptz not null default now(),
  check (winner_id <> loser_id)
);
-- Aynı kullanıcı aynı eşleşmeye bir kez oy verir.
create unique index votes_once on votes (voter_id, low_id, high_id);
create index on votes (low_id, high_id);
create index on votes (voter_id, created_at);

create table follows (
  user_id uuid not null references profiles on delete cascade,
  exhibit_id bigint not null references exhibits on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, exhibit_id)
);

create table verification_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references profiles on delete cascade,
  instagram text not null,
  code text not null,
  status request_status not null default 'draft',
  updated_at timestamptz not null default now()
);

create table reports (
  id bigint generated always as identity primary key,
  exhibit_id bigint not null references exhibits on delete cascade,
  reporter_id uuid references profiles on delete set null,
  reason text not null check (reason in ('Açık plaka', 'Çalıntı fotoğraf', 'Yanlış kategori', 'Uygunsuz içerik')),
  note text not null default '' check (char_length(note) <= 500),
  open boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index reports_once on reports (exhibit_id, reporter_id) where open;

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  body text not null,
  exhibit_id bigint references exhibits on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on notifications (user_id, created_at desc);

-- Her yeni hesaba bir garaj açılır.
create function handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username) values (new.id, 'garaj' || substr(replace(new.id::text, '-', ''), 1, 10));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Instagram adı değişirse Onaylı Garaj rozeti düşer.
create function reset_verification() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.instagram is distinct from old.instagram then
    new.verified := false;
    delete from public.verification_requests where user_id = new.id;
  end if;
  return new;
end $$;
create trigger on_instagram_change before update of instagram on profiles for each row execute function reset_verification();

create function is_moderator() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'moderator') $$;

alter table locations enable row level security;
alter table catalog enable row level security;
alter table profiles enable row level security;
alter table exhibits enable row level security;
alter table exhibit_photos enable row level security;
alter table votes enable row level security;
alter table follows enable row level security;
alter table verification_requests enable row level security;
alter table reports enable row level security;
alter table notifications enable row level security;

-- Önce her şeyi kapat, sonra yalnızca gerekeni aç.
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function is_moderator() to anon, authenticated;
grant execute on function normalize_tr(text) to anon, authenticated;

grant select on locations, catalog, exhibits, exhibit_photos to anon, authenticated;
grant select (id, username, display_name, location_id, instagram, verified, created_at) on profiles to anon, authenticated;
grant update (username, display_name, location_id, instagram) on profiles to authenticated;
grant select on votes, follows, verification_requests, reports, notifications to authenticated;
grant insert, delete on follows to authenticated;
grant update (read) on notifications to authenticated;
grant insert on catalog, locations to authenticated;

create policy "herkes okur" on locations for select using (true);
create policy "herkes okur" on catalog for select using (true);
create policy "moderatör ekler" on locations for insert to authenticated with check ((select is_moderator()));
create policy "moderatör ekler" on catalog for insert to authenticated with check ((select is_moderator()));
create policy "herkes okur" on profiles for select using (true);
create policy "kendi garajı" on profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "yayındaki, kendi ya da moderatör" on exhibits for select
  using (status = 'approved' or owner_id = (select auth.uid()) or (select is_moderator()));
create policy "görünen serginin fotoğrafı" on exhibit_photos for select
  using (exists (select 1 from exhibits e where e.id = exhibit_id));
create policy "kendi oyları ya da moderatör" on votes for select to authenticated using (voter_id = (select auth.uid()) or (select is_moderator()));
create policy "kendi takipleri" on follows for select to authenticated using (user_id = (select auth.uid()));
create policy "takip et" on follows for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from exhibits e where e.id = exhibit_id));
create policy "takibi bırak" on follows for delete to authenticated using (user_id = (select auth.uid()));
create policy "kendi talebi ya da moderatör" on verification_requests for select to authenticated using (user_id = (select auth.uid()) or (select is_moderator()));
create policy "yalnızca moderatör" on reports for select to authenticated using ((select is_moderator()));
create policy "kendi bildirimleri" on notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "okundu işaretle" on notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Vitrin görünümü: kart bilgileri ve sıralamalar tek sorguda.
create view exhibit_cards with (security_invoker = true) as
select e.id, e.owner_id, e.concept, e.year, e.engine, e.fuel, e.color, e.nickname, e.story, e.tags, e.setup, e.custom_model,
  e.rating, e.vote_count, e.win_count, e.view_count, e.published_at,
  c.type, c.brand, c.series, c.model, l.city, l.district, l.area,
  p.username, p.display_name, p.instagram, p.verified,
  (select thumb from exhibit_photos f where f.exhibit_id = e.id order by position limit 1) as cover,
  normalize_tr(concat_ws(' ', e.year, c.brand, c.series, c.model, e.custom_model, e.engine, e.nickname, l.district, l.area, p.username, p.display_name)) as search_text,
  rank() over w_city as rank_city, count(*) over (partition by l.city) as total_city,
  rank() over w_district as rank_district, count(*) over (partition by l.city, l.district) as total_district,
  rank() over w_area as rank_area, count(*) over (partition by e.location_id) as total_area,
  rank() over w_concept as rank_concept, count(*) over (partition by l.city, e.concept) as total_concept,
  rank() over w_model as rank_model, count(*) over (partition by l.city, e.catalog_id) as total_model
from exhibits e
join catalog c on c.id = e.catalog_id
join locations l on l.id = e.location_id
join profiles p on p.id = e.owner_id
where e.status = 'approved'
window w_city as (partition by l.city order by e.rating desc, e.vote_count desc, e.id),
  w_district as (partition by l.city, l.district order by e.rating desc, e.vote_count desc, e.id),
  w_area as (partition by e.location_id order by e.rating desc, e.vote_count desc, e.id),
  w_concept as (partition by l.city, e.concept order by e.rating desc, e.vote_count desc, e.id),
  w_model as (partition by l.city, e.catalog_id order by e.rating desc, e.vote_count desc, e.id);
grant select on exhibit_cards to anon, authenticated;

-- Filtre ağacındaki sayılar.
create view exhibit_facets with (security_invoker = true) as
select c.type, c.brand, c.series, c.model, e.concept, l.city, l.district, l.area, count(*)::int as n
from exhibits e join catalog c on c.id = e.catalog_id join locations l on l.id = e.location_id
where e.status = 'approved' group by 1, 2, 3, 4, 5, 6, 7, 8;
grant select on exhibit_facets to anon, authenticated;

-- Fotoğraf deposu. Dosya adresi tahmin edilemez, listelemek kapalıdır.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 4194304, array['image/jpeg', 'image/webp']);
-- Depo boş yere dolmasın: bir hesap en fazla 200 dosya tutabilir (20 sergi, foto ve küçük hâli).
create function my_file_count() returns bigint language sql stable security definer set search_path = '' as
$$ select count(*) from storage.objects where bucket_id = 'photos' and name like (select auth.uid())::text || '/%' $$;
create policy "kendi klasörüne yükler" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.my_file_count()) < 200);
create policy "kendi dosyasını görür" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Sergide kullanılan fotoğraf silinemez; yoksa onaydan sonra yerine başkası konabilirdi.
create policy "kullanılmayan dosyasını siler" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.exhibit_photos f where name in (f.path, f.thumb)));

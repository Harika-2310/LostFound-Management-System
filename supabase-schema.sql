-- LostFind production schema for Supabase.
-- Run this in Supabase SQL Editor before connecting the browser client.

create extension if not exists pgcrypto;

create type public.item_status as enum ('open','claim_pending','matched','returned','closed');
create type public.claim_status as enum ('pending','accepted','rejected','withdrawn');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  email text,
  phone text,
  city text,
  created_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  finder_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  category text not null,
  public_description text not null check (char_length(public_description) between 5 and 2000),
  approximate_location text not null,
  date_found date not null,
  status public.item_status not null default 'open',
  color text,
  public_image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.item_private_details (
  item_id uuid primary key references public.items(id) on delete cascade,
  finder_id uuid not null references public.profiles(id) on delete cascade,
  private_details text not null,
  questions jsonb not null check (jsonb_typeof(questions) = 'array'),
  exact_loss_location text not null,
  lost_time_answer text not null,
  private_image_path text,
  created_at timestamptz not null default now()
);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  claimant_id uuid not null references public.profiles(id) on delete cascade,
  submitted_answers jsonb not null default '[]',
  proof_note text,
  status public.claim_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.claim_proofs (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  file_type text not null,
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  details text,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create or replace view public.public_items as
  select id,title,category,public_description,approximate_location,date_found,status,color,public_image_url,created_at
  from public.items;

alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.item_private_details enable row level security;
alter table public.claims enable row level security;
alter table public.claim_proofs enable row level security;
alter table public.messages enable row level security;
alter table public.reports enable row level security;

create policy "public can browse safe item fields" on public.items for select using (true);
create policy "signed in users create their reports" on public.items for insert to authenticated with check (finder_id = auth.uid());
create policy "finders update their reports" on public.items for update to authenticated using (finder_id = auth.uid()) with check (finder_id = auth.uid());
create policy "finders delete their reports" on public.items for delete to authenticated using (finder_id = auth.uid());

create policy "users read their profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "users create their profile" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "users update their profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "finders manage private item details" on public.item_private_details for all to authenticated using (finder_id = auth.uid()) with check (finder_id = auth.uid());
create policy "claimants can submit claims" on public.claims for insert to authenticated with check (claimant_id = auth.uid());
create policy "claimants and finders can read claims" on public.claims for select to authenticated using (claimant_id = auth.uid() or exists (select 1 from public.items i where i.id = item_id and i.finder_id = auth.uid()));
create policy "claimants withdraw claims" on public.claims for update to authenticated using (claimant_id = auth.uid()) with check (claimant_id = auth.uid());
create policy "finders review claims" on public.claims for update to authenticated using (exists (select 1 from public.items i where i.id = item_id and i.finder_id = auth.uid()));

create policy "claim participants read proofs" on public.claim_proofs for select to authenticated using (owner_id = auth.uid() or exists (select 1 from public.claims c join public.items i on i.id = c.item_id where c.id = claim_id and (c.claimant_id = auth.uid() or i.finder_id = auth.uid())));
create policy "claimants upload proofs" on public.claim_proofs for insert to authenticated with check (owner_id = auth.uid() and exists (select 1 from public.claims c where c.id = claim_id and c.claimant_id = auth.uid()));

create policy "claim participants read messages" on public.messages for select to authenticated using (sender_id = auth.uid() or exists (select 1 from public.claims c join public.items i on i.id = c.item_id where c.id = claim_id and (c.claimant_id = auth.uid() or i.finder_id = auth.uid())));
create policy "claim participants send messages" on public.messages for insert to authenticated with check (sender_id = auth.uid() and exists (select 1 from public.claims c join public.items i on i.id = c.item_id where c.id = claim_id and (c.claimant_id = auth.uid() or i.finder_id = auth.uid())));
create policy "signed in users submit reports" on public.reports for insert to authenticated with check (reporter_id = auth.uid());

insert into storage.buckets (id,name,public) values ('item-images','item-images',false) on conflict (id) do nothing;
insert into storage.buckets (id,name,public) values ('claim-proofs','claim-proofs',false) on conflict (id) do nothing;
create policy "users upload into their item folder" on storage.objects for insert to authenticated with check (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "users upload their claim proofs" on storage.objects for insert to authenticated with check (bucket_id = 'claim-proofs' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into public.profiles(id,email) values (new.id,new.email) on conflict (id) do nothing; return new; end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

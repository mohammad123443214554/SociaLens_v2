-- Shared AI-generated search metadata for the self-hosted SociaLens graphic library.
-- The original PNG files remain on Cloudflare Pages; only compact searchable metadata lives here.
create table if not exists public.studio_element_metadata (
  asset_number integer primary key check (asset_number between 1 and 2500),
  title text not null,
  description text not null default '',
  tags text[] not null default '{}',
  search_text text not null default '',
  model text not null default 'gemini-2.5-flash',
  indexed_at timestamptz not null default now()
);

create index if not exists studio_element_metadata_search_text_idx
  on public.studio_element_metadata using gin (to_tsvector('simple', search_text));

alter table public.studio_element_metadata enable row level security;

drop policy if exists "Authenticated users can read studio element metadata" on public.studio_element_metadata;
create policy "Authenticated users can read studio element metadata"
  on public.studio_element_metadata for select to authenticated using (true);

drop policy if exists "Authenticated users can add studio element metadata" on public.studio_element_metadata;
create policy "Authenticated users can add studio element metadata"
  on public.studio_element_metadata for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update studio element metadata" on public.studio_element_metadata;
create policy "Authenticated users can update studio element metadata"
  on public.studio_element_metadata for update to authenticated using (true) with check (true);

grant select, insert, update on public.studio_element_metadata to authenticated;

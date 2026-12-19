-- Enable pgvector extension for storing CLIP / SigLIP interior reference & furniture embeddings
create extension if not exists vector;

create table if not exists public.interior_reference_embeddings (
  id text primary key,
  dataset_source text not null,
  room_type text not null,
  design_style text not null,
  color_palette_hex text[] not null default '{}',
  width_m real,
  depth_m real,
  height_m real,
  embedding vector(512),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_interior_ref_style
  on public.interior_reference_embeddings (design_style, room_type);

create index if not exists idx_interior_ref_vector
  on public.interior_reference_embeddings
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 64);

create table if not exists public.dataset_registry (
  id text primary key,
  source text not null,
  slug text not null,
  lifecycle_stage text not null check (lifecycle_stage in ('registered', 'downloaded', 'processed', 'trained', 'active')),
  image_count integer not null default 0,
  license text,
  checksum text,
  updated_at timestamptz not null default now()
);

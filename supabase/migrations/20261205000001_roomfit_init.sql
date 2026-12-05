-- RoomFit AI initial Postgres schema & Storage buckets

create extension if not exists pgcrypto;

create table if not exists public.projects (
  id text primary key,
  name text not null,
  source_kind text not null default 'upload',
  image_path text,
  image_url text,
  dimensions jsonb not null default '{"width":4.8,"length":3.9,"height":2.8}'::jsonb,
  openings jsonb not null default '[]'::jsonb,
  detected_items jsonb not null default '[]'::jsonb,
  selected_layout_id text,
  selected_movement_id text not null default 'scandinavian-modern',
  editor_items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.datasets (
  id text primary key,
  drive_folder_id text not null,
  image_count integer not null default 0,
  label_count integer not null default 0,
  has_labels boolean not null default false,
  label_format text not null default 'none',
  validation_report jsonb,
  split_counts jsonb,
  classes jsonb,
  learned_summary jsonb,
  storage_prefix text,
  updated_at timestamptz not null default now()
);

create table if not exists public.reference_images (
  id uuid primary key default gen_random_uuid(),
  dataset_id text not null references public.datasets(id) on delete cascade,
  drive_file_id text not null unique,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  storage_path text,
  public_url text,
  movement_id text,
  layout_archetype text,
  palette_hex jsonb not null default '[]'::jsonb,
  spatial_signature jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.training_runs (
  id text primary key,
  dataset_id text not null references public.datasets(id) on delete cascade,
  status text not null default 'pending',
  epochs integer not null default 50,
  current_epoch integer not null default 0,
  imgsz integer not null default 640,
  batch_size integer not null default 16,
  base_model text not null default 'yolov8n.pt',
  device text not null default 'cpu',
  metrics_history jsonb not null default '[]'::jsonb,
  best_metrics jsonb,
  weights_storage_path text,
  weights_url text,
  error_message text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists idx_projects_updated_at on public.projects (updated_at desc);
create index if not exists idx_reference_images_dataset_id on public.reference_images (dataset_id);
create index if not exists idx_training_runs_dataset_id on public.training_runs (dataset_id);
create index if not exists idx_training_runs_created_at on public.training_runs (created_at desc);

alter table public.projects enable row level security;
alter table public.datasets enable row level security;
alter table public.reference_images enable row level security;
alter table public.training_runs enable row level security;

-- Public read access for training reference metadata; all writes go through Edge Functions using server keys
create policy "Public read datasets"
  on public.datasets for select
  to anon, authenticated
  using (true);

create policy "Public read reference_images"
  on public.reference_images for select
  to anon, authenticated
  using (true);

create policy "Public read training_runs"
  on public.training_runs for select
  to anon, authenticated
  using (true);

-- Storage buckets for Drive reference images, user floorplan uploads, and trained ML weights
insert into storage.buckets (id, name, public)
values
  ('roomfit-reference-images', 'roomfit-reference-images', true),
  ('roomfit-uploads', 'roomfit-uploads', true),
  ('roomfit-models', 'roomfit-models', true)
on conflict (id) do update set public = excluded.public;

create policy "Public read roomfit storage"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id in ('roomfit-reference-images', 'roomfit-uploads', 'roomfit-models'));

-- Seed the configured Google Drive dataset record
insert into public.datasets (id, drive_folder_id, storage_prefix, classes)
values (
  '1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q',
  '1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q',
  '1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q',
  '["wall","door","window","bed","sofa","table","chair","wardrobe","desk"]'::jsonb
)
on conflict (id) do nothing;

-- Allow product images to be free stock photos hot-linked from Unsplash
-- (used for demo products). Only Unsplash photo URLs are accepted; uploaded
-- images keep using the storage key format.

alter table public.product_images drop constraint if exists product_images_path_check;
alter table public.product_images add constraint product_images_path_check check (
  path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
  or path ~ '^https://images\.unsplash\.com/photo-[0-9]+-[0-9a-f]+$'
);

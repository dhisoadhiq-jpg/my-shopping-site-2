-- Optional starter data. Change or delete all of it in the admin panel.

insert into public.settings (key, value, is_public) values
  ('store', '{"name": "Fihaara", "email": "hello@example.mv", "phone": "+960 000 0000", "address": "Malé, Maldives", "instagram": ""}', true),
  ('payment_window_hours', '48', true),
  ('order_prefix', '"FH"', false),
  ('low_stock_default', '3', true),
  ('payment_instructions', '"Transfer the exact total and use your order number as the reference. Then upload the slip on your order page."', true)
on conflict (key) do nothing;

insert into public.delivery_areas (name, fee, sort_order) values
  ('Malé', 3000, 1),
  ('Hulhumalé', 4000, 2),
  ('Villimalé', 4000, 3),
  ('Other islands (ferry/speedboat cargo)', 10000, 4)
on conflict (name) do nothing;

insert into public.bank_accounts (bank_name, account_name, account_number, currency, sort_order)
select 'Bank of Maldives', 'Fihaara Pvt Ltd', '7700000000000', 'MVR', 1
where not exists (select 1 from public.bank_accounts);

insert into public.categories (name, slug, sort_order) values
  ('Clothing', 'clothing', 1),
  ('Home', 'home', 2),
  ('Beauty', 'beauty', 3)
on conflict (slug) do nothing;

insert into public.categories (name, slug, parent_id, sort_order)
select v.name, v.slug, (select id from public.categories where slug = v.parent), v.sort_order
from (values
  ('Women', 'clothing-women', 'clothing', 1),
  ('Men', 'clothing-men', 'clothing', 2),
  ('Kitchen', 'home-kitchen', 'home', 1)
) as v(name, slug, parent, sort_order)
on conflict (slug) do nothing;

-- 1.12.0: cleaning jobs can sit on HOH Lead checklists and repeat on certain days of the week; the Cleaning Hub can be
-- the closing lead's; the Waste Log asks whether an entry is already entered on the back end.
alter table public.cleaning_tasks add column if not exists days smallint[] not null default '{}';           -- 0 = Sunday; empty = use every_days
alter table public.cleaning_tasks add column if not exists checklist_ids uuid[] not null default '{}';      -- checklist_templates it shows on
alter table public.app_settings add column if not exists cleaning_owner text not null default 'closing' check (cleaning_owner in ('closing', 'shifts'));
alter table public.app_settings add column if not exists waste_ask_back_end boolean not null default true;
alter table public.waste_entries add column if not exists in_back_end boolean;                              -- null = never asked

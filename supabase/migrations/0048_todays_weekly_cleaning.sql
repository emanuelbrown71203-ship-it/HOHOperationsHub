-- The owner calls the day's part of the closing lead's cleaning "Today's weekly cleaning" (it was "Today's PM cleaning"); same words in the store's own lists.
update public.checklist_items set label = replace(label, 'Today''s PM Cleaning', 'Today''s Weekly Cleaning') where label like '%Today''s PM Cleaning%';
update public.app_settings set lead_expectations = replace(lead_expectations::text, 'Today’s PM Cleaning', 'Today’s Weekly Cleaning')::jsonb where lead_expectations::text like '%Today’s PM Cleaning%';

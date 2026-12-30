-- The closing pictures are the closing shift's handoff pictures now (taken by the HOH Lead on Shift Handoff),
-- so a rated shift's picture count includes them.
create or replace view public.lead_rating_history
with (security_invoker = true) as
select
  h.id as handoff_id,
  h.shift_date,
  h.shift,
  h.lead_id,
  h.lead_name,
  r.rating,
  r.comment,
  r.rated_by_name,
  r.rated_at,
  h.submitted_at is not null as handoff_submitted,
  (select count(*) from public.handoff_photos p where p.handoff_id = h.id)
    + (select count(*) from public.night_photos n where n.kind = 'closing' and n.log_date = h.shift_date and n.shift = h.shift) as photo_count,
  coalesce(r.score, r.rating::numeric) as score,
  r.category_scores
from public.shift_ratings r
join public.shift_handoffs h on h.id = r.handoff_id;

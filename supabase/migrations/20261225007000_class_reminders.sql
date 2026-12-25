create function private.enqueue_zoom_reminders(p_at timestamptz default now())
returns integer language plpgsql set search_path = '' as $sql$
declare
  inserted integer;
begin
  insert into private.notifications (recipient_id, event_key, event_code)
  select enrollment.student_id,
    class.id::text || ':' || extract(epoch from class.starts_at)::text || ':' || reminder.code,
    reminder.code
  from private.zoom_classes class
  join private.enrollments enrollment on enrollment.batch_id = class.batch_id
  join lateral (
    select 'ZOOM_REMINDER_1H' as code where class.starts_at <= p_at + interval '1 hour'
    union all
    select 'ZOOM_REMINDER_24H' where class.starts_at > p_at + interval '1 hour'
      and class.starts_at <= p_at + interval '24 hours'
  ) reminder on true
  where class.cancellation_at is null and class.starts_at > p_at
    and private.has_paid_access(enrollment.id, p_at)
  order by class.starts_at, class.id, enrollment.student_id
  on conflict (recipient_id, event_key) do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$sql$;
revoke all on function private.enqueue_zoom_reminders(timestamptz) from public, anon, authenticated;

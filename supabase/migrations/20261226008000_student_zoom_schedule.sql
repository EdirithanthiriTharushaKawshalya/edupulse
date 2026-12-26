begin;
create function public.student_zoom_schedule(p_user_id uuid,p_session_id uuid,p_past boolean)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item)
    order by case when not p_past then item.starts_at end, case when p_past then item.starts_at end desc,item.id),'[]')
  from (
    select c.id,c.title,c.starts_at,b.name as batch,
      case when c.cancellation_at is not null then 'CANCELLED'
        when c.starts_at+interval '2 hours'<=now() then 'FINISHED'
        when c.starts_at<=now() then 'LIVE' else 'UPCOMING' end as state,
      case when not p_past then c.meeting_url end as meeting_url
    from private.enrollments e join private.batches b on b.id=e.batch_id
    join private.zoom_classes c on c.batch_id=b.id
    where e.student_id=p_user_id and public.resolve_application_session(p_session_id,p_user_id)='student'
      and (
        (not p_past and c.cancellation_at is null and c.starts_at+interval '2 hours'>now()
          and nullif(c.meeting_url,'') is not null and private.has_paid_access(e.id,now()))
        or (p_past and (c.cancellation_at is not null or c.starts_at+interval '2 hours'<=now()))
      )
    order by case when not p_past then c.starts_at end, case when p_past then c.starts_at end desc,c.id
    limit 100
  ) item;
$sql$;
revoke all on function public.student_zoom_schedule(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.student_zoom_schedule(uuid,uuid,boolean) to service_role;
commit;

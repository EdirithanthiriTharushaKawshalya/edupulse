begin;

create function public.class_recording_library(
  p_user_id uuid, p_session_id uuid, p_query text, p_offset integer, p_missing boolean
) returns jsonb language plpgsql stable security definer set search_path = ''
as $sql$
declare actor text := public.resolve_application_session(p_session_id,p_user_id);
begin
  if p_offset is null or p_offset < 0 or p_query is null or length(p_query)>120 or p_missing is null then
    raise exception 'Invalid recording query';
  end if;
  if actor is null or actor not in ('teacher','student') or (actor='student' and p_missing) then
    raise exception 'Recording library unavailable' using errcode='42501';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(item) order by item.starts_at desc,item.id) from (
      select c.id,c.title as class_title,b.name as batch,
        coalesce(c.recording_title,c.title) as title,c.recording_description as description,
        c.recording_url as url,c.starts_at,c.recording_expires_at as expires_at,
        coalesce(c.recording_expires_at<=now(),false) as expired
      from private.zoom_classes c join private.batches b on b.id=c.batch_id
      where c.cancellation_at is null and c.starts_at + interval '2 hours' <= now()
        and (c.recording_url is null)=p_missing
        and (p_query='' or strpos(lower(concat_ws(' ',c.title,c.recording_title,b.name)),lower(p_query))>0)
        and (
          (actor='teacher' and exists (
            select 1 from private.batch_staff s where s.batch_id=b.id and s.user_id=p_user_id and s.role_code='teacher'
          )) or
          (actor='student' and (c.recording_expires_at is null or c.recording_expires_at>now())
            and (now() at time zone 'Asia/Colombo')::date <= coalesce(b.learning_access_until,(b.ends_on + interval '3 months')::date)
            and exists (
              select 1 from private.enrollments e where e.batch_id=b.id and e.student_id=p_user_id
                and private.has_paid_access(e.id,now())
            )
          )
        )
      order by c.starts_at desc,c.id limit 25 offset p_offset
    ) item
  ),'[]'::jsonb);
end;
$sql$;

revoke all on function public.class_recording_library(uuid,uuid,text,integer,boolean) from public,anon,authenticated;
grant execute on function public.class_recording_library(uuid,uuid,text,integer,boolean) to service_role;
commit;

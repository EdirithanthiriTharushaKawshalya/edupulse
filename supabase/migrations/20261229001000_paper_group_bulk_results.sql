begin;

create function public.release_paper_group(
  p_user_id uuid,p_session_id uuid,p_group_id uuid,p_mode text
) returns integer language plpgsql security definer set search_path='' as $$
declare paper_id uuid; outcome jsonb; released integer:=0;
begin
  if p_mode is null or p_mode not in ('complete','ready') then
    raise exception 'Choose a release mode' using errcode='22023';
  end if;
  perform 1 from private.paper_lesson_groups g
    join private.batch_staff s on s.batch_id=g.batch_id and s.user_id=p_user_id and s.role_code='teacher'
  where g.id=p_group_id and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  for update of g;
  if not found then raise exception 'Paper group unavailable' using errcode='42501'; end if;
  for paper_id in select id from private.weekly_papers
    where lesson_group_id=p_group_id and status in ('RELEASED','ARCHIVED') order by id loop
    outcome:=public.release_teacher_results(p_user_id,p_session_id,paper_id,p_mode);
    if outcome->>'status'='WINDOW_OPEN' then
      raise exception 'Group submissions are still open' using errcode='22023';
    elsif outcome->>'status'='BLOCKED' then
      raise exception 'Group has unfinished marking or verification' using errcode='22023';
    elsif outcome->>'status'='RELEASED' then
      released:=released+(outcome->>'count')::integer;
    end if;
  end loop;
  return released;
end;
$$;

create or replace function public.release_paper_group(p_user_id uuid,p_session_id uuid,p_group_id uuid)
returns integer language sql security definer set search_path='' as $$
  select public.release_paper_group(p_user_id,p_session_id,p_group_id,'complete');
$$;

revoke all on function public.release_paper_group(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.release_paper_group(uuid,uuid,uuid,text) to service_role;

create or replace function public.teacher_lesson_release_queue(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.closes_at desc,item.id),'[]') from (
    select p.id,p.title,b.name as batch,lg.title as lesson,p.late_until as closes_at,p.late_until<=now() as closed, s.*
    from (
      select w.* from private.weekly_papers w
      join private.batch_staff t on t.batch_id=w.batch_id and t.user_id=p_user_id and t.role_code='teacher'
      where (p_lesson is null or w.lesson_group_id=p_lesson) and w.status in ('RELEASED','ARCHIVED')
        and public.resolve_application_session(p_session_id,p_user_id)='teacher'
      order by w.late_until desc,w.id limit (case when p_lesson is null then 100 else null end)
    ) p join private.batches b on b.id=p.batch_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id
    cross join lateral (
      select count(*) filter(where state='READY') as ready,
        count(*) filter(where state='AWAITING_UPLOAD_SCAN') as upload_scan,
        count(*) filter(where state='AWAITING_MARKS') as awaiting_marks,
        count(*) filter(where state='AWAITING_MARKED_PDF') as marked_pdf_scan,
        count(*) filter(where state='NO_SUBMISSION') as missing,
        count(*) filter(where state='RELEASED') as released,max(released_at) as last_released_at
      from private.paper_release_candidates(p.id)
    ) s
  ) item;
$sql$;
commit;

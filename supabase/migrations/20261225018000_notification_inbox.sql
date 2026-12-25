create function public.web_notifications(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item."createdAt" desc,item.id),'[]')
  from (
    select id,event_code as code,created_at as "createdAt",read_at as "readAt"
    from private.notifications
    where recipient_id=p_user_id and public.resolve_application_session(p_session_id,p_user_id) is not null
    order by created_at desc,id limit 50
  ) item;
$sql$;

create function public.mark_web_notification_seen(p_user_id uuid,p_session_id uuid,p_notification_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is null then return false; end if;
  update private.notifications set read_at=coalesce(read_at,now())
    where id=p_notification_id and recipient_id=p_user_id;
  return found;
end;
$sql$;
revoke all on function public.web_notifications(uuid,uuid), public.mark_web_notification_seen(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.web_notifications(uuid,uuid), public.mark_web_notification_seen(uuid,uuid,uuid) to service_role;

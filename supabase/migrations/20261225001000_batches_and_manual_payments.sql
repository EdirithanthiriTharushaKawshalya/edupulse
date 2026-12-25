create table private.batches (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  time_zone text not null,
  medium text not null check (medium in ('en', 'si')),
  payment_due_day smallint not null check (payment_due_day between 1 and 31)
);

create table private.batch_staff (
  batch_id uuid not null references private.batches(id),
  user_id uuid not null,
  role_code text not null check (role_code in ('teacher', 'marker')),
  primary key (batch_id, user_id, role_code),
  foreign key (user_id, role_code) references private.user_roles(user_id, role_code)
);

create table private.course_weeks (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references private.batches(id),
  week_number integer not null check (week_number > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  unique (batch_id, week_number)
);

create table private.enrollments (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references private.batches(id),
  student_id uuid not null,
  role_code text generated always as ('student'::text) stored,
  plan text not null check (plan in ('MONTHLY', 'FULL_COURSE', 'COMPLIMENTARY')),
  status text not null check (status in ('ACTIVE', 'WITHDRAWN', 'COMPLETED')),
  enrolled_at timestamptz not null default now(),
  unique (batch_id, student_id),
  foreign key (student_id, role_code) references private.user_roles(user_id, role_code)
);

create table private.payment_obligations (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references private.enrollments(id),
  installment smallint not null check (installment between 1 and 4),
  amount_in_cents bigint not null check (amount_in_cents > 0),
  due_at timestamptz not null,
  grace_ends_at timestamptz not null check (grace_ends_at >= due_at),
  satisfied_at timestamptz,
  unique (enrollment_id, installment)
);

create table private.payment_records (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  obligation_id uuid not null unique references private.payment_obligations(id),
  teacher_id uuid not null references auth.users(id),
  source text not null default 'MANUAL' check (source = 'MANUAL'),
  currency text not null default 'LKR' check (currency = 'LKR'),
  amount_in_cents bigint not null check (amount_in_cents > 0),
  paid_on date not null,
  reference text check (length(reference) between 1 and 120),
  note text check (length(note) between 1 and 1000),
  recorded_at timestamptz not null default now()
);

create table private.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  batch_id uuid references private.batches(id),
  event_code text not null,
  entity_id uuid not null,
  created_at timestamptz not null default now()
);

create index enrollments_student_idx on private.enrollments(student_id, batch_id);
create index batch_staff_user_idx on private.batch_staff(user_id, batch_id);
create index payment_obligations_due_idx on private.payment_obligations(grace_ends_at) where satisfied_at is null;
create index audit_batch_date_idx on private.audit_logs(batch_id, created_at desc);

alter table private.batches enable row level security;
alter table private.batch_staff enable row level security;
alter table private.course_weeks enable row level security;
alter table private.enrollments enable row level security;
alter table private.payment_obligations enable row level security;
alter table private.payment_records enable row level security;
alter table private.audit_logs enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

-- An expired outstanding obligation blocks access irrespective of background task timing.
create function private.has_paid_access(p_enrollment_id uuid, p_at timestamptz)
returns boolean
language sql stable
set search_path = ''
as $sql$
  select exists (
    select 1 from private.enrollments e
    where e.id = p_enrollment_id and e.status = 'ACTIVE'
      and (e.plan = 'COMPLIMENTARY' or (
        exists (
          select 1 from private.payment_obligations o
          where o.enrollment_id = e.id and o.installment = 1 and o.satisfied_at <= p_at
        )
        and not exists (
          select 1 from private.payment_obligations o
          where o.enrollment_id = e.id and o.grace_ends_at <= p_at
            and (o.satisfied_at is null or o.satisfied_at > p_at)
        )
      ))
  );
$sql$;
revoke all on function private.has_paid_access(uuid, timestamptz) from public, anon, authenticated;

create function public.confirm_manual_payment(
  p_teacher_id uuid, p_obligation_id uuid, p_request_id uuid, p_amount_in_cents bigint,
  p_paid_on date, p_reference text default null, p_note text default null
) returns uuid
language plpgsql security definer
set search_path = ''
as $sql$
declare
  obligation private.payment_obligations%rowtype;
  enrollment private.enrollments%rowtype;
  prior private.payment_records%rowtype;
  new_id uuid;
begin
  select * into obligation from private.payment_obligations
    where id = p_obligation_id for update;
  if not found then raise exception 'Payment obligation unavailable'; end if;

  select * into enrollment from private.enrollments where id = obligation.enrollment_id for update;
  perform 1 from private.batch_staff
    where batch_id = enrollment.batch_id and user_id = p_teacher_id and role_code = 'teacher'
    for key share;
  if not found then raise exception 'Batch access denied' using errcode = '42501'; end if;

  select * into prior from private.payment_records where request_id = p_request_id;
  if found then
    if prior.obligation_id = p_obligation_id and prior.teacher_id = p_teacher_id
       and prior.amount_in_cents = p_amount_in_cents and prior.paid_on = p_paid_on
       and prior.reference is not distinct from p_reference and prior.note is not distinct from p_note then
      return prior.id;
    end if;
    raise exception 'The request identifier already belongs to another confirmation';
  end if;

  if enrollment.status <> 'ACTIVE' or enrollment.plan = 'COMPLIMENTARY'
      or obligation.satisfied_at is not null or p_amount_in_cents is distinct from obligation.amount_in_cents
      or p_paid_on is null or p_paid_on > (now() at time zone 'Asia/Colombo')::date then
    raise exception 'Payment cannot satisfy this obligation';
  end if;

  insert into private.payment_records (request_id, obligation_id, teacher_id, amount_in_cents, paid_on, reference, note)
  values (p_request_id, p_obligation_id, p_teacher_id, p_amount_in_cents, p_paid_on, p_reference, p_note)
  returning id into new_id;

  update private.payment_obligations set satisfied_at = now() where id = obligation.id;
  insert into private.audit_logs (actor_id, batch_id, event_code, entity_id)
  values (p_teacher_id, enrollment.batch_id, 'PAYMENT_MANUALLY_CONFIRMED', new_id);
  return new_id;
end;
$sql$;
revoke all on function public.confirm_manual_payment(uuid, uuid, uuid, bigint, date, text, text) from public, anon, authenticated;
grant execute on function public.confirm_manual_payment(uuid, uuid, uuid, bigint, date, text, text) to service_role;

# Hosted account bootstrap

Use only the owner-authorized development project for synthetic accounts. Review the linked project reference before any write. The application has no public registration endpoint.

1. Open Authentication settings. Disable public and anonymous sign-up. Use the required password complexity and disable unused providers. Configure the application origin and exact /auth/recovery redirect for each environment. Verify the password verification hook and its five-attempt, 15-minute lockout policy in the hosted project before setting EDUPULSE_PASSWORD_HOOK_VERIFIED=true.
2. Configure server-only SUPABASE_SERVICE_ROLE_KEY, EDUPULSE_AUTH_SECRET, RESEND_API_KEY and TRANSACTIONAL_EMAIL_FROM. Set EDUPULSE_APP_URL to the trusted web origin. Configure Supabase Auth SMTP independently for recovery email. Keep secrets out of SQL Editor, chat and the mobile environment.
3. Use the Supabase Dashboard to create the first authorized Technical Administrator and Teacher identities. Assign each a unique identity and an independently generated password. Deliver credentials through the owner's approved channel. Record the Auth user UUID, never the password, in the role assignment operation.
4. Apply a private role assignment and account-setup row for each known Auth UUID using the transaction below. Use 'technical_admin' or 'teacher' for those first accounts. Only mark an account setup complete if the owner's password setup process has already been completed.
5. For a synthetic Student or Marker, use the respective role, a unique temporary password sent through an approved channel, and the seven-day setup row described below. Assign synthetic batch staff and enrolments through approved development data setup. An identity without a role or batch association receives no associated role or batch data.
6. Verify password, recovery, first-login, OTP, session replacement and revocation before opening the system to students. Native mobile holds its access token in memory. Device restarts require a new sign-in until approved secure native storage is integrated.

For the initial owner-controlled account, replace the illustrative UUID and choose exactly one role:

```sql
begin;
insert into private.user_roles (user_id, role_code)
values ('00000000-0000-0000-0000-000000000000', 'technical_admin');

insert into private.account_setup (user_id, password_changed_at)
values ('00000000-0000-0000-0000-000000000000', now());
commit;
```

For an account with a temporary password, use the real Auth UUID and this account setup row within the same role-assignment transaction:

```sql
insert into private.account_setup (user_id, temporary_expires_at)
values ('00000000-0000-0000-0000-000000000000', now() + interval '7 days');
```

Check for existing roles before assigning one. The web login requires exactly one application role per identity. Split identities are used for development role testing.

[Supabase password-verification hooks](https://supabase.com/docs/guides/auth/auth-hooks)

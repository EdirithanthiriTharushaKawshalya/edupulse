-- Apply explicitly as the owner on the approved hosted development project.
-- Requires Supabase Cron to be enabled in that project.
select cron.schedule(
  'edupulse-zoom-reminders',
  '*/5 * * * *',
  'select private.enqueue_zoom_reminders();'
);

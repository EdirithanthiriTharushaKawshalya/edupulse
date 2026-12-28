// Public RPC contract. Private tables are intentionally absent.
export type Database = {
  public: {
    Tables: Record<never, never>;
    Views: Record<never, never>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
    Functions: {
      submit_account_recovery_request: { Args: { p_email: string; p_message: string; p_source_digest: string | null }; Returns: boolean };
      list_account_recovery_requests: { Args: { p_user_id: string; p_session_id: string; p_handled: boolean; p_offset: number }; Returns: unknown };
      handle_account_recovery_request: { Args: { p_user_id: string; p_session_id: string; p_request_id: string }; Returns: boolean };
      teacher_paper_setup: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      create_paper_group_with_submission: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_group_id: string; p_paper_id: string; p_title: string; p_deadline: string; p_instructions: string }; Returns: number };
      assign_paper_group_scripts: { Args: { p_user_id: string; p_session_id: string; p_group_id: string; p_marker_id: string; p_submissions: string[] }; Returns: number };
      release_paper_group: { Args: { p_user_id: string; p_session_id: string; p_group_id: string; p_mode?: "complete" | "ready" }; Returns: number };
      save_paper_lesson_group: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_id: string; p_title: string }; Returns: undefined };
      set_paper_group_deadline: { Args: { p_user_id: string; p_session_id: string; p_group: string; p_deadline: string }; Returns: undefined };
      save_lesson_paper: { Args: { p_user_id: string; p_session_id: string; p_group: string; p_id: string;
        p_title: string; p_deadline: string | null; p_instructions: string }; Returns: undefined };
      publish_lesson_paper: { Args: { p_user_id: string; p_session_id: string; p_id: string }; Returns: number };
      paper_lesson_groups_for_actor: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      grouped_paper_work_queue: { Args: { p_user_id: string; p_session_id: string; p_lesson: string | null }; Returns: unknown };
      teacher_grouped_paper_progress: { Args: { p_user_id: string; p_session_id: string; p_lesson: string | null }; Returns: unknown };
      teacher_grouped_pending_uploads: { Args: { p_user_id: string; p_session_id: string; p_lesson: string | null }; Returns: unknown };
      teacher_lesson_release_queue: { Args: { p_user_id: string; p_session_id: string; p_lesson: string | null }; Returns: unknown };
      teacher_result_release_queue: { Args: { p_user_id: string; p_session_id: string; p_paper_id?: string }; Returns: unknown };
      release_teacher_results: { Args: { p_user_id: string; p_session_id: string; p_paper_id: string; p_mode: "ready" | "complete" }; Returns: unknown };
      marker_total_work: { Args: { p_user_id: string; p_session_id: string; p_script_id: string }; Returns: unknown };
      submit_marker_total: { Args: { p_user_id: string; p_session_id: string; p_script_id: string; p_earned: number; p_available: number }; Returns: string };
      teacher_marked_scan_target: { Args: { p_user_id: string; p_session_id: string; p_asset_id: string }; Returns: string | null };
      finish_teacher_marked_scan: { Args: { p_user_id: string; p_session_id: string; p_asset_id: string; p_bytes: number; p_clean: boolean }; Returns: string };
      teacher_paper_progress: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      teacher_pdf_scan_target: { Args: { p_user_id: string; p_session_id: string; p_asset_id: string }; Returns: string | null };
      student_paper_upload_states: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      finish_teacher_pdf_scan: { Args: { p_user_id: string; p_session_id: string; p_asset_id: string; p_bytes: number; p_clean: boolean }; Returns: string };
      paper_work_queue: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      pending_teacher_paper_uploads: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      assign_reviewed_script: { Args: { p_user_id: string; p_session_id: string; p_submission_id: string; p_marker_id: string }; Returns: undefined };
      paper_script_download: { Args: { p_user_id: string; p_session_id: string; p_id: string }; Returns: string | null };
      teacher_marked_pdf: { Args: { p_user_id: string; p_session_id: string; p_record_id: string }; Returns: string | null };
      marker_paper_work: { Args: { p_user_id: string; p_session_id: string; p_script_id: string }; Returns: unknown };
      prepare_marked_script_upload: { Args: { p_user_id: string; p_session_id: string; p_script_id: string }; Returns: { asset_id: string; object_path: string }[] };
      complete_marker_paper: { Args: { p_user_id: string; p_session_id: string; p_script_id: string; p_options: string[];
        p_entries: { id: string; marks: number; reason: string; explanation: string }[]; p_feedback: string; p_skip_attachment: boolean }; Returns: undefined };
      teacher_paper_review: { Args: { p_user_id: string; p_session_id: string; p_paper_id: string }; Returns: unknown };
      release_reviewed_paper: { Args: { p_user_id: string; p_session_id: string; p_paper_id: string }; Returns: number };
      technical_admin_overview: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      technical_admin_audit: { Args: { p_user_id: string; p_session_id: string; p_query: string; p_offset: number }; Returns: unknown };
      technical_admin_sessions: { Args: { p_user_id: string; p_session_id: string; p_query: string }; Returns: unknown };
      technical_admin_end_session: { Args: { p_user_id: string; p_session_id: string; p_target: string }; Returns: boolean };
      technical_admin_operations: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      technical_admin_record_evidence: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_kind: string; p_outcome: string; p_completed_at: string; p_reference: string }; Returns: undefined };
      technical_admin_announce_maintenance: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_title: string; p_message: string; p_start: string; p_end: string; p_emergency: boolean }; Returns: undefined };
      technical_admin_record_incident: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_title: string; p_severity: string; p_body: string }; Returns: undefined };
      technical_admin_update_incident: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_incident_id: string; p_body: string; p_resolve: boolean }; Returns: undefined };
      delete_unused_batch: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_name: string }; Returns: undefined };
      record_batch_export: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string }; Returns: undefined };
      request_batch_deletion: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_name: string }; Returns: undefined };
      batch_deletion_workspace: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      approve_batch_deletion: { Args: { p_user_id: string; p_session_id: string; p_request_id: string }; Returns: undefined };
      export_completed_batch: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string }; Returns: unknown };
      student_zoom_schedule: { Args: { p_user_id: string; p_session_id: string; p_past: boolean }; Returns: unknown };
      message_contacts: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      read_direct_messages: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_contact: string }; Returns: unknown };
      send_direct_message: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_contact: string; p_id: string; p_body: string }; Returns: undefined };
      teacher_announcement_workspace: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      send_teacher_announcement: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string;
        p_student_id: string | null; p_id: string; p_title: string; p_body: string }; Returns: undefined };
      update_teacher_batch: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_name: string;
        p_starts_on: string; p_ends_on: string; p_medium: string; p_due_day: number }; Returns: undefined };
      save_teacher_class_plan: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_batch_id: string;
        p_title: string; p_starts_at: string; p_edit: boolean }; Returns: undefined };
      publish_teacher_zoom_link: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_batch_id: string;
        p_url: string | null }; Returns: undefined };
      save_teacher_batch_details: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_name: string; p_starts_on: string; p_ends_on: string; p_medium: string; p_due_day: number; p_grade: number | null; p_edit: boolean }; Returns: undefined };
      zoom_recording_library: { Args: { p_user_id: string; p_session_id: string; p_query: string; p_offset: number; p_missing: boolean; p_batch: string | null; p_class: string | null }; Returns: unknown };
      teacher_upcoming_zoom_session: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_class_id: string }; Returns: unknown };
      add_zoom_session: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_batch_id: string; p_title: string; p_starts_at: string; p_url: string }; Returns: undefined };
      save_zoom_recording: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_url: string | null; p_title: string | null; p_description: string | null; p_expires_at: string | null }; Returns: undefined };
      teacher_payment_register: { Args: { p_user_id: string; p_session_id: string; p_batch: string | null; p_month: string | null; p_paid: boolean | null; p_offset: number; p_grade: number | null }; Returns: unknown };
      marker_payment_workspace: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      record_marker_payment: { Args: { p_user_id: string; p_session_id: string; p_marker: string; p_month: string; p_paid_on: string; p_amount: number | null }; Returns: undefined };
      save_drive_lesson: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_batch: string | null; p_title: string | null; p_month: string | null; p_file: string | null; p_remove: boolean }; Returns: undefined };
      drive_lesson_library: { Args: { p_user_id: string; p_session_id: string; p_query: string; p_offset: number }; Returns: unknown };
      claim_drive_recording: { Args: { p_lease_id: string }; Returns: unknown };
      finish_drive_recording: { Args: { p_lease_id: string; p_retry: boolean }; Returns: undefined };
      class_recording_library: { Args: { p_user_id: string; p_session_id: string; p_query: string; p_offset: number; p_missing: boolean }; Returns: unknown };
      video_library: { Args: { p_user_id: string; p_session_id: string; p_query: string; p_offset: number }; Returns: unknown };
      manage_video_lesson: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_title: string;
        p_video_id: string; p_batches: string[]; p_publish: boolean; p_remove: boolean }; Returns: undefined };
      save_teacher_video_lesson: {
        Args: { p_user_id: string; p_session_id: string; p_id: string; p_batch_id: string; p_title: string; p_video_id: string; p_publish: boolean };
        Returns: undefined;
      };
      can_upload_class_recording: {
        Args: { p_user_id: string; p_session_id: string; p_id: string }; Returns: boolean;
      };
      save_monthly_class_resource: {
        Args: { p_user_id: string; p_session_id: string; p_id: string; p_cancel: boolean;
          p_recording_url: string | null; p_recording_title: string | null; p_recording_description: string | null; p_expires_at: string | null; p_installment: number | null };
        Returns: undefined;
      };
      set_teacher_batch_zoom: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_url: string }; Returns: undefined };
      set_teacher_learning_extension: { Args: { p_user_id: string; p_session_id: string; p_batch_id: string; p_until: string | null }; Returns: undefined };
      save_teacher_zoom_class: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_batch_id: string;
        p_title: string; p_starts_at: string; p_url: string | null; p_edit: boolean }; Returns: undefined };
      teacher_class_attendance: { Args: { p_user_id: string; p_session_id: string; p_class_id: string }; Returns: unknown };
      save_class_attendance: { Args: { p_user_id: string; p_session_id: string; p_class_id: string; p_records: { id: string; status: string }[] }; Returns: undefined };
      student_attendance: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      teacher_attendance_alerts: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      review_attendance_alert: { Args: { p_user_id: string; p_session_id: string; p_id: string; p_note: string }; Returns: undefined };
      list_teacher_batches: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      create_teacher_batch: {
        Args: { p_user_id: string; p_session_id: string; p_id: string; p_name: string; p_starts_on: string; p_ends_on: string; p_medium: string; p_due_day: number };
        Returns: string;
      };
      schedule_teacher_class: {
        Args: { p_user_id: string; p_session_id: string; p_id: string; p_batch_id: string; p_title: string; p_starts_at: string; p_meeting_url: string };
        Returns: string;
      };
      is_development_seed_target: { Args: { p_project_ref: string }; Returns: boolean };
      web_notifications: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      mark_web_notification_seen: { Args: { p_user_id: string; p_session_id: string; p_notification_id: string }; Returns: boolean };
      web_dashboard: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      web_replacement_devices: { Args: { p_user_id: string }; Returns: unknown };
      web_account_state: { Args: { p_user_id: string }; Returns: unknown };
      record_initial_password_change: { Args: { p_user_id: string }; Returns: boolean };
      issue_privileged_login_code: { Args: { p_user_id: string; p_session_id: string; p_digest: string }; Returns: boolean };
      verify_privileged_login_code: { Args: { p_user_id: string; p_session_id: string; p_digest: string; p_replace_session_id?: string }; Returns: string };
      admit_student_session: { Args: { p_user_id: string; p_session_id: string; p_replace_session_id?: string }; Returns: string };
      admit_development_staff_session: { Args: { p_user_id: string; p_session_id: string; p_project_ref: string; p_replace_session_id?: string }; Returns: string };
      revoke_web_session: { Args: { p_user_id: string; p_session_id: string; p_all?: boolean }; Returns: undefined };
      list_web_sessions: { Args: { p_user_id: string; p_session_id: string }; Returns: unknown };
      touch_application_session: { Args: { p_user_id: string; p_session_id: string }; Returns: boolean };
      resolve_application_session: {
        Args: { p_session_id: string; p_user_id: string };
        Returns: string | null;
      };
      student_overview: {
        Args: { p_student_id: string; p_session_id: string; p_batch_id: string };
        Returns: unknown;
      };
      prepare_submission_upload: {
        Args: { p_student_id: string; p_session_id: string; p_assignment_id: string };
        Returns: { asset_id: string; object_path: string }[];
      };
      start_mcq_attempt: {
        Args: { p_user_id: string; p_session_id: string; p_assignment_id: string; p_type: "INITIAL" | "FINAL" };
        Returns: string;
      };
      view_mcq_attempt: {
        Args: { p_user_id: string; p_session_id: string; p_attempt_id: string };
        Returns: unknown;
      };
      save_mcq_answer: {
        Args: { p_user_id: string; p_session_id: string; p_attempt_id: string; p_question_id: string; p_option_id: string | null; p_position: number };
        Returns: undefined;
      };
      submit_mcq_attempt: {
        Args: { p_user_id: string; p_session_id: string; p_attempt_id: string; p_acknowledged_unanswered: boolean };
        Returns: number;
      };
      confirm_manual_payment: {
        Args: {
          p_teacher_id: string;
          p_obligation_id: string;
          p_request_id: string;
          p_amount_in_cents: number;
          p_paid_on: string;
          p_reference?: string;
          p_note?: string;
        };
        Returns: string;
      };
    };
  };
};

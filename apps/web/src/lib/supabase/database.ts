// Public RPC contract. Private tables are intentionally absent.
export type Database = {
  public: {
    Tables: Record<never, never>;
    Views: Record<never, never>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
    Functions: {
      save_teacher_video_lesson: {
        Args: { p_user_id: string; p_session_id: string; p_id: string; p_batch_id: string; p_title: string; p_video_id: string; p_publish: boolean };
        Returns: undefined;
      };
      update_teacher_class_resource: {
        Args: { p_user_id: string; p_session_id: string; p_id: string; p_cancel: boolean;
          p_recording_url: string | null; p_recording_title: string | null; p_recording_description: string | null; p_expires_at: string | null };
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

// Public RPC contract. Private tables are intentionally absent.
export type Database = {
  public: {
    Tables: Record<never, never>;
    Views: Record<never, never>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
    Functions: {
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

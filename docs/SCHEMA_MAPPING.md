# Schema mapping

Logical names from database specification sections 5 and 8 map to the planned targets below. Application tables remain private unless an explicit migration and permission test expose a projection. Views require verified invoker restrictions or a private server-only interface.

| Source | Logical object | Target | Status |
| --- | --- | --- | --- |
| T01 | `roles` | private.roles | Phase 1 baseline |
| T02 | `users` | auth.users + private.account_security (account controls) | Planned |
| T03 | `user_roles` | private.user_roles | Phase 1 baseline |
| T04 | `student_profiles` | private.student_profiles | Planned |
| T05 | `auth_otp_codes` | private.auth_otp_codes (pending enforcement design) | Planned |
| T06 | `password_reset_tokens` | Supabase Auth recovery; private provisioned activation state if required | Planned |
| T07 | `user_sessions` | Supabase Auth sessions + private.user_sessions (application registry) | Session validation schema; hosted verification pending |
| T08 | `login_attempts` | private.login_attempts | Planned |
| T09 | `notifications` | private.notifications | Inbox schema; hosted verification pending |
| T10 | `audit_logs` | private.audit_logs | Event schema; hosted verification pending |
| T11 | `file_assets` | private.file_assets + private Supabase Storage objects | Asset and bucket schema; hosted verification pending |
| T12 | `system_settings` | private.system_settings | Planned |
| T13 | `batches` | private.batches | Batch schema; hosted verification pending |
| T14 | `batch_staff` | private.batch_staff | Staff schema; hosted verification pending |
| T15 | `course_weeks` | private.course_weeks | Week schema; hosted verification pending |
| T16 | `enrollments` | private.enrollments | Enrollment schema; hosted verification pending |
| T17 | `payment_plans` | private.payment_plans | Planned |
| T18 | `batch_payment_settings` | private.batch_payment_settings | Planned |
| T19 | `payment_obligations` | private.payment_obligations | Obligation schema; hosted verification pending |
| T20 | `payment_records` | private.payment_records | Manual settlement transaction; hosted verification pending |
| T21 | `access_status_history` | private.access_status_history | Planned |
| T22 | `syllabus_versions` | private.syllabus_versions | Version schema; hosted verification pending |
| T23 | `syllabus_units` | private.syllabus_units | Unit schema; hosted verification pending |
| T24 | `syllabus_subtopics` | private.syllabus_subtopics | Subtopic schema; hosted verification pending |
| T25 | `skills` | private.skills | Planned |
| T26 | `subtopic_skills` | private.subtopic_skills | Planned |
| T27 | `mistake_types` | private.mistake_types | Planned |
| T28 | `subtopic_mistake_types` | private.subtopic_mistake_types | Planned |
| T29 | `weekly_papers` | private.weekly_papers | Paper schema; hosted verification pending |
| T30 | `paper_documents` | private.paper_documents | Planned |
| T31 | `optional_question_groups` | private.optional_question_groups | Planned |
| T32 | `paper_questions` | private.paper_questions | Paper item schema |
| T33 | `paper_subquestions` | private.paper_subquestions | Planned |
| T34 | `marking_points` | private.marking_points | Planned |
| T35 | `paper_item_subtopics` | private.paper_item_subtopics | Planned |
| T36 | `paper_item_skills` | private.paper_item_skills | Planned |
| T37 | `paper_item_error_options` | private.paper_item_error_options | Planned |
| T38 | `student_paper_assignments` | private.student_paper_assignments | Assignment schema; hosted verification pending |
| T39 | `answer_submissions` | private.answer_submissions | Planned |
| T40 | `submission_versions` | private.submission_versions | Submission version schema; hosted verification pending |
| T41 | `reupload_requests` | private.reupload_requests | Planned |
| T42 | `marker_availability` | private.marker_availability | Planned |
| T43 | `script_assignments` | private.script_assignments | Allocation schema; hosted verification pending |
| T44 | `marking_records` | private.marking_records | Marking header and optimistic version schema |
| T45 | `optional_question_selections` | private.optional_question_selections | Planned |
| T46 | `marking_entries` | private.marking_entries | Marking entry schema and autosave |
| T47 | `marking_errors` | private.marking_errors | Planned |
| T48 | `marking_feedback` | private.marking_feedback | Planned |
| T49 | `marking_workflow_actions` | private.marking_workflow_actions | Planned |
| T50 | `paper_results` | private.paper_results | Planned |
| T51 | `result_versions` | private.result_versions | Result version schema; hosted verification pending |
| T52 | `quality_sample_items` | private.quality_sample_items | Planned |
| T53 | `student_subtopic_evidence` | private.student_subtopic_evidence | Planned |
| T54 | `student_subtopic_status` | private.student_subtopic_status | Planned |
| T55 | `question_difficulty_stats` | private.question_difficulty_stats | Planned |
| T56 | `performance_recommendations` | private.performance_recommendations | Planned |
| T57 | `improvement_packages` | private.improvement_packages | Package schema; hosted verification pending |
| T58 | `package_versions` | private.package_versions | Version schema; hosted verification pending |
| T59 | `package_subtopics` | private.package_subtopics | Mapping schema; hosted verification pending |
| T60 | `package_resources` | private.package_resources | Planned |
| T61 | `package_textbook_exercises` | private.package_textbook_exercises | Planned |
| T62 | `mcq_questions` | private.mcq_questions | Question schema; hosted verification pending |
| T63 | `mcq_options` | private.mcq_options (solutions require server-side projection) | Option schema; hosted verification pending |
| T64 | `package_mcq_questions` | private.package_mcq_questions | Planned |
| T65 | `package_assignments` | private.package_assignments | Assignment schema; hosted verification pending |
| T66 | `package_stage_progress` | private.package_stage_progress | Planned |
| T67 | `exercise_confirmations` | private.exercise_confirmations | Confirmation workflow pending |
| T68 | `mcq_attempts` | private.mcq_attempts | Attempt schema; hosted verification pending |
| T69 | `mcq_attempt_questions` | private.mcq_attempt_questions | Question order schema; hosted verification pending |
| T70 | `mcq_attempt_answers` | private.mcq_attempt_answers | Answer schema; hosted verification pending |
| T71 | `monitoring_tasks` | private.monitoring_tasks | Planned |
| T72 | `zoom_classes` | private.zoom_classes | Class schema; hosted verification pending |
| T73 | `attendance_records` | private.attendance_records | Attendance schema; hosted verification pending |
| T74 | `attention_alerts` | private.attention_alerts | Alert schema; hosted verification pending |
| T75 | `alert_actions` | private.alert_actions | Planned |
| T76 | `backup_runs` | private.backup_runs | Planned |
| T77 | `deletion_requests` | private.deletion_requests | Planned |
| T78 | `deletion_audit_records` | private.deletion_audit_records | Planned |
| T79 | `maintenance_windows` | private.maintenance_windows | Planned |
| T80 | `support_incidents` | private.support_incidents | Planned |
| T81 | `system_health_events` | private.system_health_events | Planned |
| T82 | `languages` | private.languages | Planned |
| T83 | `syllabus_unit_translations` | private.syllabus_unit_translations | Translation schema; hosted verification pending |
| T84 | `syllabus_subtopic_translations` | private.syllabus_subtopic_translations | Translation schema; hosted verification pending |
| V01 | `vw_current_user_access` | private.vw_current_user_access | Planned |
| V02 | `vw_payment_status` | private.vw_payment_status | Planned |
| V03 | `vw_paper_submission_report` | private.vw_paper_submission_report | Planned |
| V04 | `vw_marker_workload` | private.vw_marker_workload | Planned |
| V05 | `vw_student_progress_series` | private.vw_student_progress_series | Planned |
| V06 | `vw_student_current_subtopic_performance` | private.vw_student_current_subtopic_performance | Planned |
| V07 | `vw_question_difficulty` | private.vw_question_difficulty | Planned |
| V08 | `vw_active_package_workload` | private.vw_active_package_workload | Planned |
| V09 | `vw_attention_centre` | private.vw_attention_centre | Planned |
| V10 | `vw_student_dashboard_summary` | private.vw_student_dashboard_summary | Planned |
| V11 | `vw_teacher_dashboard_summary` | private.vw_teacher_dashboard_summary | Planned |
| V12 | `vw_backup_and_health_status` | private.vw_backup_and_health_status | Planned |
| V13 | `vw_localized_syllabus` | private.vw_localized_syllabus | Planned |
| Tagging addendum ?3.1 | `question_subtopics` | private.question_subtopics | Planned |
| Tagging addendum ?3.1 | `question_skills` | private.question_skills | Planned |

Supabase owns Auth credentials, refresh/recovery material and object metadata. Application migrations must never shadow provider-owned tables. Job claims and outbox records will be additive. The role registry is deliberately inaccessible to API roles until a full authorization policy is tested.

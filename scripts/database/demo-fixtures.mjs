import { createHash } from "node:crypto";

export const seedTag = "edupulse-dev-v1";
export const accountSpecs = [
  { key: "administrator", role: "technical_admin", name: "Demo Administrator" },
  { key: "teacher", role: "teacher", name: "Demo Mathematics Teacher" },
  ...Array.from({ length: 3 }, (_, i) => ({ key: `marker-${i + 1}`, role: "marker", name: `Demo Marker ${i + 1}` })),
  ...Array.from({ length: 20 }, (_, i) => ({ key: `student-${String(i + 1).padStart(2, "0")}`, role: "student", name: `Demo Student ${i + 1}` })),
].map((account) => ({ ...account, email: `${account.key}@edu-demo.example` }));

export function fixtureId(ref, key) {
  const hex = createHash("sha256").update(`${ref}:${seedTag}:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// Only trusted ASCII fixture text enters the PDF. No forms, links, scripts or attachments.
export function samplePdf(lines) {
  const escape = (text) => text.replace(/[^\x20-\x7e]/g, "?").replace(/[()\\]/g, "\\$&");
  const stream = `BT /F1 12 Tf 50 780 Td 18 TL ${lines.map((line) => `(${escape(line)}) Tj T*`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let document = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(document);
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(document);
  document += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(document);
}

export function buildDemo(ref, anchor, accounts, subtopics = new Map(), studentSlots) {
  const at = (days, hours = 0) => new Date(Date.parse(anchor) + (days * 24 + hours) * 3600000).toISOString();
  const day = (days) => at(days).slice(0, 10);
  const key = (name) => fixtureId(ref, name);
  const rows = [];
  const files = [];
  const add = (table, data, primary = ["id"]) => {
    rows.push({ table, data, primary });
    return data.id;
  };

  const teacher = accounts.teacher;
  const markers = [accounts["marker-1"], accounts["marker-2"], accounts["marker-3"]];
  const filesPrefix = `${seedTag}/${ref}/`;
  const pdf = (name, owner, lines, assignment = null, pending = false) => {
    const id = key(name);
    const bucket = pending ? "edu-quarantine" : "edu-documents";
    const object_path = `${filesPrefix}${id}.pdf`;
    const bytes = samplePdf(["EDUPULSE - SYNTHETIC DEVELOPMENT FIXTURE", ...lines]);
    files.push({ bucket, path: object_path, bytes });
    return add("file_assets", { id, bucket, object_path, uploaded_by: owner, bytes: bytes.length,
      scan_status: pending ? "PENDING" : "CLEAN", created_at: at(0), assignment_id: assignment });
  };

  for (const spec of accountSpecs) {
    if (studentSlots && !Object.hasOwn(accounts, spec.key)) continue;
    const user_id = accounts[spec.key];
    if (!user_id) throw new Error("Synthetic Auth inventory is incomplete.");
    add("user_roles", { user_id, role_code: spec.role }, ["user_id", "role_code"]);
    // These controlled test credentials already meet the permanent-password rule.
    add("account_setup", { user_id, password_changed_at: at(0) }, ["user_id"]);
  }

  for (let cohort = 0; cohort < 2; cohort++) {
    const code = `grade-${cohort + 10}`;
    const commonDue = cohort === 0 ? -3 : -9;
    const batch = add("batches", { id: key(code), name: `Demo Grade ${cohort + 10} Mathematics ${cohort ? "Sinhala" : "English"}`,
      starts_on: day(-65), ends_on: day(55), time_zone: "Asia/Colombo", medium: cohort ? "si" : "en", payment_due_day: Number(day(commonDue).slice(-2)) });
    for (const [index, user_id] of [teacher, ...markers].entries()) {
      add("batch_staff", { batch_id: batch, user_id, role_code: index ? "marker" : "teacher" }, ["batch_id", "user_id", "role_code"]);
    }
    for (let n = 1; n <= 6; n++) add("course_weeks", {
      id: key(`${code}:week:${n}`), batch_id: batch, week_number: n,
      starts_at: at(-42 + n * 7), ends_at: at(-35 + n * 7),
    });
    const paperDates = [[-41,-34],[-27,-20],[-13,-6],[-1,1],[9,16]];
    const papers = paperDates.map(([release, deadline], n) => {
      const names = ["Number patterns", "Linear equations", "Algebraic expansion", "Simultaneous equations", "Geometry review"];
      const paper = add("weekly_papers", { id: key(`${code}:paper:${n}`), batch_id: batch, title: `Demo paper ${n + 1}: ${names[n]}`,
        release_at: at(release), deadline_at: at(deadline), late_until: at(deadline + 1), status: n === 4 ? "DRAFT" : "RELEASED" });
      for (const [purpose, lines] of [
        ["QUESTION_PAPER", ["1. Solve 2x + 5 = 17. [2 marks]", "2(a). Expand (x + 2)(x - 3). [3 marks]",
          ...(n >= 3 ? ["Choose one: 3A or 3B. [2 marks]", "3A. Solve 3x + 4 = 19.", "3B. Solve 5x - 6 = 19."] : [])]],
        ["MARKING_SCHEME", ["1. 2x = 12. Award one mark for each valid step.", "2(a). x^2 - x - 6. Award one mark for each term.",
          ...(n >= 3 ? ["3A. 3x = 15, x = 5. 3B. 5x = 25, x = 5. Mark only the selected option."] : [])]],
      ]) add("paper_documents", { paper_id: paper, file_id: pdf(`${paper}:${purpose}`, teacher, lines), purpose }, ["paper_id", "purpose"]);
      const question = (suffix, item_type, label, maximum_hundredths, parent_id = null, display_order = 1) =>
        add("paper_items", { id: key(`${paper}:${suffix}`), paper_id: paper, parent_id, item_type, label, display_order, maximum_hundredths });
      const q1 = question("q1", "QUESTION", "1. Solve 2x + 5 = 17", 200);
      const q2 = question("q2", "QUESTION", "2. Expand the double brackets", 300, null, 2);
      const sub = question("q2a", "SUBQUESTION", "2(a) Expand and collect terms", 300, q2);
      const points = [1, 2, 3].map((point) => question(`p${point}`, "MARKING_POINT", `2(a) term ${point}`, 100, sub, point));
      if (n >= 3) {
        const group = add("paper_optional_groups", {
          id: key(`${paper}:choice`), paper_id: paper, label: "Choose either 3A or 3B", required_choices: 1,
        });
        const choices = [
          question("q3a", "QUESTION", "3A. Solve 3x + 4 = 19", 200, null, 3),
          question("q3b", "QUESTION", "3B. Solve 5x - 6 = 19", 200, null, 4),
        ];
        for (const item_id of choices) add("paper_optional_choices", { group_id: group, paper_id: paper, item_id }, ["group_id","item_id"]);
      }
      const subtopic = subtopics.get(cohort + 10);
      if (subtopic) add("paper_item_subtopics", { item_id: q1, subtopic_id: subtopic }, ["item_id", "subtopic_id"]);
      return { id: paper, keys: [q1, ...points], release, deadline };
    });

    const packageId = add("improvement_packages", { id: key(`${code}:package`), batch_id: batch, title: "Demo algebra foundations" });
    const version = add("package_versions", { id: key(`${code}:version`), package_id: packageId, version: 1, published_at: at(-18) });
    for (const [index, [content_type, title, body]] of [
      ["NOTE", "Balance both sides", "Apply the same operation to both sides so the equality remains true."],
      ["WORKED_EXAMPLE", "Solve 3x + 5 = 20", "Subtract 5 to get 3x = 15, then divide both sides by 3 to get x = 5."],
      ["TEXTBOOK_INSTRUCTIONS", "Independent practice", "Solve 2x + 7 = 19 on paper, then substitute your result to check both sides."],
      ["YOUTUBE_LINK", "Solving two-step equations (Khan Academy)", "https://www.youtube.com/watch?v=_y_Q3_B2Vh8"],
    ].entries()) add("package_resources", { id: key(`${version}:resource:${index}`), version_id: version,
      content_type, title, body, display_order: index + 1 });
    const subtopic = subtopics.get(cohort + 10);
    if (subtopic) add("package_subtopics", { version_id: version, subtopic_id: subtopic }, ["version_id", "subtopic_id"]);
    const bank = Array.from({ length: 10 }, (_, n) => {
      const answer = n + 3;
      const question = add("mcq_questions", { id: key(`${version}:q:${n}`), version_id: version,
        prompt: `Solve 2x + 5 = ${2 * answer + 5}.`, display_order: n + 1 });
      const options = [answer - 1, answer, answer + 2].map((value, i) => ({
        id: add("mcq_options", { id: key(`${question}:option:${i}`), question_id: question, answer: String(value), is_correct: i === 1 }),
        text: String(value), correct: i === 1,
      }));
      if (subtopic) add("question_subtopics", { question_id: question, subtopic_id: subtopic }, ["question_id", "subtopic_id"]);
      return { question, options, prompt: `Solve 2x + 5 = ${2 * answer + 5}.` };
    });

    const classes = [-10, 1, 3].map((offset, i) => add("zoom_classes",
      { id: key(`${code}:class:${i}`), batch_id: batch, title: ["Demo worked examples", "Demo equations revision", "Demo cancelled tutorial"][i],
        starts_at: at(offset), meeting_url: "", cancellation_at: i === 2 ? at(0) : null,
        recording_url: i === 0 ? "https://edu-demo.example/recordings/algebra" : null }));

    for (let n = 0; n < 10; n++) {
      const studentKey = studentSlots
        ? studentSlots[cohort][n]
        : `student-${String(cohort * 10 + n + 1).padStart(2, "0")}`;
      if (!studentKey) continue;
      const student = accounts[studentKey];
      const enrolment = key(`${code}:student:${n}`);
      const plan = n === 1 || n === 8 ? "COMPLIMENTARY" : n === 2 ? "FULL_COURSE" : "MONTHLY";
      const recent = cohort === 0 && n === 9;
      const alreadySuspended = cohort === 1 && (n === 4 || n === 5);
      add("enrollments", { id: enrolment, batch_id: batch, student_id: student, plan, status: "ACTIVE", enrolled_at: at(recent ? -2 : -60) });
      const isUnpaid = n === 4 || n === 5;
      if (plan !== "COMPLIMENTARY") {
        const dues = plan === "FULL_COURSE" ? [-60] : recent ? [-2, commonDue + 30, commonDue + 60, commonDue + 90] : [commonDue - 60, commonDue - 30, commonDue, commonDue + 30];
        dues.forEach((due, i) => {
          const paid = due <= 0 && (i < 2 || !isUnpaid);
          const cents = plan === "FULL_COURSE" ? 800000 : 250000;
          const obligation = add("payment_obligations", { id: key(`${enrolment}:due:${i}`), enrollment_id: enrolment,
            installment: i + 1, amount_in_cents: cents, due_at: at(due), grace_ends_at: at(due + 5), satisfied_at: paid ? at(due) : null });
          if (paid) add("payment_records", { id: key(`${obligation}:payment`), request_id: key(`${obligation}:request`), obligation_id: obligation,
            teacher_id: teacher, amount_in_cents: cents, source: "MANUAL", currency: "LKR", paid_on: day(due), reference: `DEMO-${cohort}-${n}-${i}`, recorded_at: at(due) });
        });
      }

      for (let i = 0; i < 4; i++) {
        const paper = papers[i];
        if (recent && i < 3) continue;
        const status = alreadySuspended && i === 3 ? "NOT_ASSIGNED_ACCESS_SUSPENDED" : "ASSIGNED";
        const assignment = add("student_paper_assignments", { id: key(`${paper.id}:${n}:assigned`), paper_id: paper.id,
          enrollment_id: enrolment, status });
        if (status !== "ASSIGNED" || (n === 6 && (cohort === 0 || i === 1 || i === 3)) || (recent && i === 3)) continue;
        if (i === 3 && n === 7) {
          pdf(`${assignment}:pending`, student, ["Sample PDF waiting in quarantine. No scan was run."], assignment, true);
          continue;
        }
        // Late fixtures are only historically possible while the late window has elapsed.
        const eligibility = i !== 3 && n % 3 === 0 ? "LATE" : "ON_TIME";
        const acceptedDate = i === 3 ? 0 : paper.deadline + (eligibility === "LATE" ? 0 : -1);
        const acceptedAt = at(acceptedDate, eligibility === "LATE" ? 4 : 0);
        const file = pdf(`${assignment}:script`, student,
          ["Anonymous sample answer script", "1. 2x + 5 = 17, so x = 6.", i % 2 ? "2(a). x^2 - x - 6." : "2(a). x^2 + x - 6."], assignment);
        const submission = add("submission_versions", { id: key(`${assignment}:submission`), assignment_id: assignment, file_id: file,
          version: 1, eligibility, accepted_at: acceptedAt, is_current: true });
        const marker = markers[(n < 5 ? 0 : n < 8 ? 1 : 2)];
        const script = add("script_assignments", { id: key(`${submission}:marker`), submission_id: submission, marker_id: marker,
          assigned_at: acceptedAt, anonymous_code: `DEMO-${cohort + 10}-${i + 1}-${String(n + 1).padStart(2, "0")}` });
        if (i === 3 && n % 3 === 0) continue;
        const state = i < 3 ? "SUBMITTED" : n === 1 ? "RETURNED" : "DRAFT";
        const record = add("marking_records", { id: key(`${script}:marks`), script_assignment_id: script,
          state, version: 1, updated_at: at(i === 3 ? 0 : paper.deadline + 1) });
        const marks = state === "DRAFT" ? [100] : n % 4 === 0 ? [200,100,100,100] :
          n % 4 === 1 ? [100 + i * 20,70 + i * 10,70,60] :
          n % 4 === 2 ? [180 - i * 25,90 - i * 10,70,55] : [70,30 + i * 10,30,30];
        marks.forEach((mark, j) => add("marking_entries",
          { record_id: record, paper_item_id: paper.keys[j], marks_hundredths: mark }, ["record_id", "paper_item_id"]));
        if (state === "SUBMITTED") {
          const released = i < 2 || n % 2 === 0;
          add("result_versions", { id: key(`${assignment}:result`), assignment_id: assignment, version: 1,
            score_hundredths: marks.reduce((sum, mark) => sum + mark, 0), available_hundredths: 500,
            feedback: "Synthetic feedback: show each algebraic step.", released_at: released ? at(paper.deadline + 2) : null,
            released_by: released ? teacher : null });
        }
      }

      if (!recent) add("attendance_records", { class_id: classes[0], enrollment_id: enrolment,
        status: n % 5 === 0 ? "ABSENT" : n % 5 === 1 ? "EXCUSED" : "PRESENT",
        marked_by: teacher, marked_at: at(-10, 1) }, ["class_id", "enrollment_id"]);
      const event = n === 0 ? "RESULT_RELEASED" : n <= 2 ? "PACKAGE_ASSIGNED" :
        n === 4 || n === 5 ? "PAYMENT_DUE_TODAY" : n === 6 ? "PAPER_DUE_24H" : "PAPER_RELEASED";
      const notifiedAt = n === 4 || n === 5 ? commonDue : n === 6 ? 0 : n <= 2 ? -12 : -1;
      add("notifications", { id: key(`${enrolment}:notification`), recipient_id: student, event_key: `${seedTag}:${enrolment}`, event_code: event, created_at: at(notifiedAt) });
      if (n === 6) add("attention_alerts", { id: key(`${enrolment}:alert`), enrollment_id: enrolment,
        event_key: `${seedTag}:${enrolment}:missing`, event_code: "REPEATED_NON_SUBMISSION", created_at: at(-2) });

      if (n > 2) continue;
      const assigned = add("package_assignments", { id: key(`${enrolment}:package`), version_id: version,
        enrollment_id: enrolment, assigned_at: at(-12), due_at: at(n === 2 ? -2 : 7), completed_at: n === 0 ? at(-4) : null });
      const phases = n === 0 ? ["INITIAL", "FINAL"] : n === 1 ? ["INITIAL"] : [];
      for (const phase of phases) {
        const finished = n === 0;
        const answered = finished ? (phase === "INITIAL" ? 6 : 8) : 3;
        const attempt = add("mcq_attempts", { id: key(`${assigned}:${phase}`), assignment_id: assigned, attempt_type: phase,
          started_at: at(phase === "INITIAL" ? -11 : -5), submitted_at: finished ? at(phase === "INITIAL" ? -10 : -4) : null,
          last_position: finished ? 10 : 3, points: finished ? answered : null });
        bank.forEach(({ question, prompt, options }, index) => {
          add("mcq_attempt_questions", { attempt_id: attempt, question_id: question, position: index + 1, prompt_snapshot: prompt }, ["attempt_id", "question_id"]);
          options.forEach((option, i) => add("mcq_attempt_options", { attempt_id: attempt, question_id: question, option_id: option.id,
            display_order: i + 1, answer_snapshot: option.text, was_correct: option.correct }, ["attempt_id", "question_id", "option_id"]));
          if (index < answered) add("mcq_attempt_answers", { attempt_id: attempt, question_id: question,
            option_id: options.find((option) => option.correct).id, saved_at: at(phase === "INITIAL" ? -11 : -5) }, ["attempt_id", "question_id"]);
        });
      }
      if (n === 0) for (const stage_code of ["INITIAL_MCQ", "LEARNING_MATERIALS", "WORKED_EXAMPLES", "TEXTBOOK_EXERCISE", "FINAL_MCQ"]) {
        add("package_stage_progress", { assignment_id: assigned, stage_code, completed_at: at(stage_code === "INITIAL_MCQ" ? -10 : -4) }, ["assignment_id", "stage_code"]);
      }
      if (n === 2) add("notifications", { id: key(`${assigned}:overdue`), recipient_id: student, event_key: `${seedTag}:${assigned}:overdue`,
        event_code: "PACKAGE_OVERDUE", created_at: at(-2) });
    }
  }
  return { rows, files };
}

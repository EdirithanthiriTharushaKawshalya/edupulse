export const demoAccounts = {
  student: { role: "Student", name: "Kavindi Perera", email: "student@edupulse.example", views: ["Overview", "Exams", "Payments", "Progress", "Learning"] },
  teacher: { role: "Teacher", name: "Malith Fernando", email: "teacher@edupulse.example", views: ["Overview", "Exams", "Payments", "Progress", "Learning"] },
  marker: { role: "Marker", name: "Nadeesha Silva", email: "marker@edupulse.example", views: ["Overview", "Marking"] },
  admin: { role: "Technical Administrator", name: "Ishara Jayasinghe", email: "admin@edupulse.example", views: ["Overview", "Activity"] },
} as const;

export type DemoRole = keyof typeof demoAccounts;

export const paper = {
  title: "Algebra and equations",
  deadline: "Friday, 5:00 PM · Asia/Colombo",
  code: "EP-204",
  questions: [
    { label: "Solve 3x + 5 = 20.", answer: "Subtract 5: 3x = 15. Divide by 3: x = 5.", maximum: 2 },
    { label: "Expand (x + 2)(x − 3).", answer: "Multiply each term, then collect like terms: x² − x − 6.", maximum: 3 },
  ],
};

export const pastResults = [
  { title: "Fractions and percentages", percent: 64 },
  { title: "Indices and logarithms", percent: 72 },
  { title: "Linear graphs", percent: 78 },
];

export const lessons = [
  { title: "Solving linear equations", detail: "A 12-minute lesson with one worked example", explanation: "Keep the equation balanced. Subtract the same number from both sides, then divide both sides by the coefficient of x.", example: "2x + 7 = 19 → 2x = 12 → x = 6" },
  { title: "Expanding double brackets", detail: "An 8-minute lesson with one worked example", explanation: "Multiply each term in the first bracket by each term in the second bracket. Add the resulting terms and combine like terms.", example: "(x + 4)(x − 2) = x² + 2x − 8" },
];

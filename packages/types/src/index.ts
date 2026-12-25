export interface ApiStatus {
  service: "edupulse";
  apiVersion: 1;
}

export interface StudentOverview {
  access: "ACTIVE" | "RESTRICTED";
  papers: { id: string; assignmentId: string; title: string; deadlineAt: string; lateUntil: string }[];
  releasedResults: {
    id: string;
    title: string;
    releasedAt: string;
    earnedHundredths: number;
    availableHundredths: number;
  }[];
}

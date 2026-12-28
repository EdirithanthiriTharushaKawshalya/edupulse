export interface ApiStatus {
  service: "edupulse";
  apiVersion: 1;
}

export type GroupSubmissionState = "OPEN" | "PENDING_VERIFICATION" | "FINALIZED" | "REJECTED_FINAL";

export interface StudentOverview {
  access: "ACTIVE" | "RESTRICTED";
  papers: { id: string; assignmentId: string; title: string; deadlineAt: string; lateUntil: string; groupSubmissionState?: GroupSubmissionState }[];
  releasedResults: {
    id: string;
    title: string;
    releasedAt: string;
    earnedHundredths: number;
    availableHundredths: number;
  }[];
}

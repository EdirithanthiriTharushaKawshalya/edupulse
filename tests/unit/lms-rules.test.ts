import { expect, test } from "vitest";
import { parseYoutubeVideoId, recordingUrl, studentDashboardSchema } from "@edupulse/validation";
import { performanceCategory, questionDifficulty } from "../../apps/web/src/features/analytics/domain/academic-rules";
import { submissionWindow } from "../../apps/web/src/features/submissions/domain/submission-window";
import { consecutiveAbsences } from "../../apps/web/src/features/classes/domain/attendance";
import { youtubeEmbedUrl, zoomMeetingUrl } from "../../apps/web/src/features/learning/domain/media";

test.each([
  [850, 1000, "EXCELLENT"], [849, 1000, "STRONG"], [700, 1000, "STRONG"],
  [699, 1000, "DEVELOPING"], [500, 1000, "DEVELOPING"], [499, 1000, "WEAK"],
  [300, 1000, "WEAK"], [299, 1000, "CRITICAL"], [499, 499, "INSUFFICIENT_EVIDENCE"],
])("classifies %i earned out of %i hundredths as %s", (earned, available, category) => {
  expect(performanceCategory({ earned, available })).toBe(category);
});

test("question difficulty waits for ten eligible scripts and uses weighted totals", () => {
  const scores = Array.from({ length: 9 }, () => ({ earned: 30, available: 50 }));
  expect(questionDifficulty(scores)).toBe("INSUFFICIENT_EVIDENCE");
  expect(questionDifficulty([...scores, { earned: 200, available: 200 }])).toBe("EASY");
  expect(questionDifficulty(Array.from({ length: 10 }, () => ({ earned: 80, available: 100 })))).toBe("VERY_EASY");
});

test("late submission window closes exactly after twenty-four hours", () => {
  const opens = new Date("2026-01-01T07:00:00Z");
  const due = new Date("2026-01-02T07:00:00Z");
  expect(submissionWindow(new Date(+opens - 1), opens, due)).toBe("NOT_OPEN");
  expect(submissionWindow(due, opens, due)).toBe("ON_TIME");
  expect(submissionWindow(new Date(+due + 1), opens, due)).toBe("LATE");
  expect(submissionWindow(new Date(+due + 86_400_000), opens, due)).toBe("CLOSED");
});

test("attendance streak omits non-applicable records and resets on presence", () => {
  expect(consecutiveAbsences(["ABSENT", "PRESENT", "ABSENT", "EXCUSED", "NOT_APPLICABLE", "ABSENT"])).toBe(2);
});

test("only canonical video identifiers and Zoom meeting hosts are accepted", () => {
  expect(youtubeEmbedUrl("AbCDeFG1234")).toBe("https://www.youtube-nocookie.com/embed/AbCDeFG1234");
  expect(() => youtubeEmbedUrl("https://example.com")).toThrow();
  expect(zoomMeetingUrl.safeParse("https://us02web.zoom.us/j/123456?pwd=example").success).toBe(true);
  expect(zoomMeetingUrl.safeParse("https://zoom.us.example.com/j/123456").success).toBe(false);
  expect(zoomMeetingUrl.safeParse("").success).toBe(false);
});

test("publication accepts canonical YouTube links and recordings reject lookalike hosts", () => {
  expect(parseYoutubeVideoId("https://youtu.be/AbCDeFG1234?si=hi")).toBe("AbCDeFG1234");
  expect(parseYoutubeVideoId("https://www.youtube.com/watch?v=AbCDeFG1234")).toBe("AbCDeFG1234");
  expect(parseYoutubeVideoId("https://youtube.com.example.com/watch?v=AbCDeFG1234")).toBeUndefined();
  expect(recordingUrl.safeParse("https://drive.google.com/file/d/synthetic123/view?usp=sharing").success).toBe(true);
  expect(recordingUrl.safeParse("https://drive.google.com.example.com/file/d/synthetic123/view").success).toBe(false);
  expect(recordingUrl.safeParse("https://drive.google.com/drive/folders/synthetic123").success).toBe(false);
  expect(recordingUrl.safeParse("https://us02web.zoom.us/rec/share/test").success).toBe(false);
});

test.each(["", "invalid URL", "https://example.com/j/123456", null])(
  "the student dashboard preserves class details without an actionable Zoom link for %j",
  (url) => {
    const nextClass = { title: "Algebra revision", startsAt: "2026-12-26T15:00:00Z", url };
    const parsed = studentDashboardSchema.parse({
      role: "student",
      records: [{
        id: "9344a726-90cf-42fc-a59d-a5dc76491088",
        title: "Grade 10 Mathematics",
        overview: { access: "ACTIVE", papers: [], releasedResults: [] },
        nextClass,
      }],
    });
    expect(parsed.records[0]?.nextClass).toEqual({ ...nextClass, url: "", isLive: false });
  },
);

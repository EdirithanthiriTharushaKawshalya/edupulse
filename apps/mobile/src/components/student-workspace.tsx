"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { StudentAttendance } from "@edupulse/ui/components/student-attendance";
import { PaymentStanding } from "@edupulse/ui/components/payment-standing";
import { LearningMaterials } from "@edupulse/ui/components/learning-materials";
import { VideoLessonCard } from "@edupulse/ui/components/video-lesson-card";
import { videoLibraryPageSize } from "@edupulse/validation";
import { Button } from "@edupulse/ui";
import { getApiClient } from "@/lib/api/client";

type Dashboard = Awaited<ReturnType<NonNullable<ReturnType<typeof getApiClient>>["studentDashboard"]>>;
type Videos = Awaited<ReturnType<NonNullable<ReturnType<typeof getApiClient>>["studentVideos"]>>;
const messages: Record<string, string> = {
  FIRST_LOGIN_REQUIRED: "Change your temporary password in the EduPulse website first.",
  DEVICE_LIMIT: "Two devices are already active. Sign out on another device first.",
  SESSION_EXPIRED: "Your session expired. Sign in again.",
  SIGN_IN_FAILED: "Sign-in failed. Check your details or contact your teacher.",
  AUTH_UNAVAILABLE: "Sign-in is unavailable. Contact your EduPulse administrator.",
  DASHBOARD_UNAVAILABLE: "The dashboard could not be loaded. Try again.",
  VIDEOS_UNAVAILABLE: "The video library could not be loaded. Try again.",
};

export function StudentWorkspace() {
  const [token, setToken] = useState("");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [quarantined, setQuarantined] = useState<Record<string, string>>({});
  const [showVideos, setShowVideos] = useState(false);
  const [videos, setVideos] = useState<Videos | null>(null);
  const [videoQuery, setVideoQuery] = useState("");
  const [videoPage, setVideoPage] = useState(1);

  function showError(error: unknown) {
    const code = error instanceof Error ? error.message : "";
    if (code === "SESSION_EXPIRED") {
      setToken("");
      setDashboard(null);
      setShowVideos(false);
      setVideos(null);
    }
    setNotice(messages[code] ?? "Could not reach EduPulse. Check your connection and try again.");
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    event.currentTarget.reset();
    setPending(true);
    setNotice("");
    try {
      const api = getApiClient();
      if (!api) throw new Error("AUTH_UNAVAILABLE");
      const next = await api.signInStudent({ email: String(form.get("email")), password: String(form.get("password")) });
      setToken(next);
      setDashboard(await api.studentDashboard(next));
    } catch (error) {
      showError(error);
    } finally {
      setPending(false);
    }
  }

  async function refresh() {
    setPending(true);
    setNotice("");
    try {
      const api = getApiClient();
      if (!api) throw new Error("DASHBOARD_UNAVAILABLE");
      setDashboard(await api.studentDashboard(token));
    } catch (error) {
      showError(error);
    } finally {
      setPending(false);
    }
  }

  async function loadVideos(query: string, page: number) {
    setShowVideos(true);
    setPending(true);
    setNotice("");
    try {
      const api = getApiClient();
      if (!api) throw new Error("VIDEOS_UNAVAILABLE");
      setVideos(await api.studentVideos(token, query, page));
      setVideoQuery(query);
      setVideoPage(page);
    } catch (error) {
      showError(error);
    } finally {
      setPending(false);
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>, assignmentId: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("paper");
    if (!(file instanceof File) || file.size === 0) return;
    setPending(true);
    setNotice("");
    try {
      const api = getApiClient();
      if (!api) throw new Error("DASHBOARD_UNAVAILABLE");
      const result = await api.uploadSubmission(assignmentId, file, token, AbortSignal.timeout(120000));
      if (result.state === "QUARANTINE") setQuarantined((current) => ({
        ...current, [assignmentId]: "PDF uploaded for verification. It has not been accepted yet.",
      }));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The PDF could not be uploaded.");
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    const current = token;
    setToken("");
    setDashboard(null);
    setQuarantined({});
    setShowVideos(false);
    setVideos(null);
    setPending(true);
    setNotice("");
    try {
      await getApiClient()?.endStudentSession(current);
    } catch {
      setNotice("Signed out on this app. If the session is still listed, end it from your web account.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg p-5">
      <div className="flex items-center gap-2.5 text-sm font-bold text-[#102039]">
        <Image src="/edupulse-mark.png" width={36} height={36} alt="" unoptimized className="rounded-lg" />
        EduPulse
      </div>
      <h1 className="my-4 text-3xl font-semibold tracking-tight">{token ? showVideos ? "Video lessons" : "Your study workspace" : "Student sign-in"}</h1>
      {!token ? (
        <form onSubmit={signIn} className="grid gap-4 rounded-lg border border-border bg-card p-5">
          <label className="grid gap-1 text-sm">Account email<input className="min-h-11 rounded border border-border px-3" type="email" name="email" autoComplete="username" required /></label>
          <label className="grid gap-1 text-sm">Password<input className="min-h-11 rounded border border-border px-3" type="password" name="password" autoComplete="current-password" required /></label>
          <Button type="submit" disabled={pending}>{pending ? "Signing in..." : "Sign in"}</Button>
        </form>
      ) : showVideos ? (
        <section className="grid gap-4">
          <Button onClick={() => { setShowVideos(false); setVideos(null); setNotice(""); }} disabled={pending} className="w-fit border border-border bg-card text-primary">Back to workspace</Button>
          <form className="flex flex-wrap gap-2" onSubmit={(event) => {
            event.preventDefault();
            void loadVideos(String(new FormData(event.currentTarget).get("q") ?? "").trim(), 1);
          }}>
            <input aria-label="Search video lessons" name="q" maxLength={120} placeholder="Search by lesson title"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-sm" />
            <Button type="submit" disabled={pending}>Search</Button>
          </form>
          {pending && <p role="status" className="text-sm">Loading videos…</p>}
          {!!videos?.driveItems.length && <LearningMaterials lessons={[]} recordings={[]} driveLessons={videos.driveItems.slice(0, videoLibraryPageSize)} />}
          {videos && (videos.items.length ? <div className="grid gap-3">{videos.items.slice(0, videoLibraryPageSize).map((lesson) =>
            <article key={`${lesson.id}:${lesson.video_id}`} className="rounded-xl border border-border bg-card p-4">
              <VideoLessonCard title={lesson.title} videoId={lesson.video_id} />
            </article>)}</div> : !videos.driveItems.length && <p className="text-muted-foreground">No video lessons found.</p>)}
          {videos && (videoPage > 1 || Math.max(videos.items.length, videos.driveItems.length) > videoLibraryPageSize) &&
            <nav aria-label="Video library pages" className="flex flex-wrap items-center gap-3">
              {videoPage > 1 && <Button disabled={pending} onClick={() => loadVideos(videoQuery, videoPage - 1)}>Previous</Button>}
              <span className="text-sm">Page {videoPage}</span>
              {Math.max(videos.items.length, videos.driveItems.length) > videoLibraryPageSize && <Button disabled={pending} onClick={() => loadVideos(videoQuery, videoPage + 1)}>Next</Button>}
            </nav>}
        </section>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => loadVideos("", 1)}>Video lessons</Button>
            <Button disabled={pending} onClick={refresh}>Refresh workspace</Button>
            <Button disabled={pending} onClick={signOut} className="border border-border bg-card text-primary">Sign out</Button>
          </div>
          {dashboard?.records.length === 0 && <p>You have no batch enrolments yet.</p>}
          <div className="grid gap-4">{dashboard?.records.map((batch) => (
            <section key={batch.id} className="rounded-lg border border-border bg-card p-5">
              <h2 className="text-lg font-semibold">{batch.title}</h2>
              {batch.overview.access === "RESTRICTED" && <p className="mt-2 text-sm">Protected work is restricted. Contact your teacher about access.</p>}
              {batch.nextClass && <p className="mt-3 text-sm">
                {batch.nextClass.isLive ? "Class in progress" : "Next class"}: {batch.nextClass.title}{" "}
                {batch.nextClass.url && <a className="font-medium text-primary underline" href={batch.nextClass.url} target="_blank" rel="noreferrer">Join Zoom</a>}
              </p>}
              <PaymentStanding payments={batch.payments} />
              <StudentAttendance attendance={batch.attendance} />
              <LearningMaterials driveLessons={batch.driveLessons} lessons={batch.lessons} recordings={batch.recordings} classHistory={batch.classHistory} />
              <h3 className="mt-4 font-semibold">Current papers</h3>
              {batch.overview.papers.length ? <ul className="mt-2 grid gap-3 text-sm">{batch.overview.papers.map((item) => (
                <li key={item.id} className="rounded-lg border border-border p-3">
                  <p className="font-medium">{item.title}</p>
                  <form onSubmit={(event) => upload(event, item.assignmentId)} className="mt-2 grid gap-2">
                    <label className="grid gap-1 text-sm">Answer script PDF
                      <input className="max-w-full" type="file" name="paper" accept="application/pdf,.pdf" required />
                    </label>
                    <Button type="submit" disabled={pending}>Upload PDF</Button>
                  </form>
                  {quarantined[item.assignmentId] && <p role="status" className="mt-2 text-sm">{quarantined[item.assignmentId]}</p>}
                </li>
              ))}</ul>
                : <p className="text-sm text-muted-foreground">No current papers.</p>}
              <h3 className="mt-4 font-semibold">Released results</h3>
              {batch.overview.releasedResults.length ? <ul className="mt-1 grid gap-2 text-sm">{batch.overview.releasedResults.map((item) => (
                <li key={item.id}>{item.title} · {Math.round(100 * item.earnedHundredths / item.availableHundredths)}%</li>
              ))}</ul> : <p className="text-sm text-muted-foreground">No released results.</p>}
            </section>
          ))}</div>
        </>
      )}
      {notice && <p role="status" className="mt-4 text-sm text-destructive">{notice}</p>}
    </main>
  );
}

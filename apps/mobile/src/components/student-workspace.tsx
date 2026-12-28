"use client";

import { useCallback, useState, type FormEvent } from "react";
import Image from "next/image";
import { Bell, BookOpen, CalendarDays, ChevronRight, FileText, House, LayoutGrid, MessageCircle, Play, Shield, Wallet } from "lucide-react";
import { StudentPapers } from "./student-papers";
import { StudentActivity, type ActivityView } from "./student-activity";
import { StudentAttendance } from "@edupulse/ui/components/student-attendance";
import { PaymentList } from "@edupulse/ui/components/payment-standing";
import { LearningMaterials } from "@edupulse/ui/components/learning-materials";
import { VideoLessonCard } from "@edupulse/ui/components/video-lesson-card";
import { videoLibraryPageSize } from "@edupulse/validation";
import { Button, EmptyState, FilterBar, FilterSearch, StatusBadge } from "@edupulse/ui";
import { getApiClient, getWebsiteLink } from "@/lib/api/client";

type Dashboard = Awaited<ReturnType<NonNullable<ReturnType<typeof getApiClient>>["studentDashboard"]>>;
type Videos = Awaited<ReturnType<NonNullable<ReturnType<typeof getApiClient>>["studentVideos"]>>;
type View = "overview" | "papers" | "payments" | "videos" | "more" | ActivityView;
const headings: Record<View, string> = {
  overview: "Your study workspace", papers: "Papers and results", payments: "Payments",
  videos: "Video lessons", more: "More", classes: "Zoom classes", recordings: "Class recordings",
  messages: "Messages", notifications: "Notifications", sessions: "Active sessions",
};
const tabItems = [
  { view: "overview", label: "Home", icon: House },
  { view: "papers", label: "Papers", icon: FileText },
  { view: "classes", label: "Classes", icon: CalendarDays },
  { view: "videos", label: "Videos", icon: Play },
  { view: "more", label: "More", icon: LayoutGrid },
] as const;
const moreItems = [
  { view: "recordings", icon: Play },
  { view: "messages", icon: MessageCircle },
  { view: "notifications", icon: Bell },
  { view: "payments", icon: Wallet },
  { view: "sessions", icon: Shield },
] as const;
const panel = "min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";
const secondary = "border border-border bg-card text-primary";
const input = "min-h-11 min-w-0 rounded-xl border border-border bg-white px-3";
const dateTime = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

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
  const [view, setView] = useState<View>("overview");
  const [videos, setVideos] = useState<Videos | null>(null);
  const [videoQuery, setVideoQuery] = useState("");
  const [videoPage, setVideoPage] = useState(1);

  const endLocalSession = useCallback(() => {
    setToken("");
    setDashboard(null);
    setView("overview");
    setVideos(null);
    setVideoQuery("");
    setVideoPage(1);
  }, []);

  const expireSession = useCallback(() => {
    endLocalSession();
    setNotice(messages.SESSION_EXPIRED);
  }, [endLocalSession]);

  function showError(error: unknown) {
    const code = error instanceof Error ? error.message : "";
    if (code === "SESSION_EXPIRED") {
      expireSession();
      return;
    }
    setNotice(messages[code] ?? "Could not reach EduPulse. Check your connection and try again.");
  }

  function selectView(next: View) {
    if (next === view || pending) return;
    setView(next);
    setNotice("");
    if (next === "videos" && !videos) void loadVideos("", 1);
    window.scrollTo({ top: 0 });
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

  async function signOut() {
    const current = token;
    endLocalSession();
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

  const brand = <div className="flex items-center gap-2.5 text-base font-semibold tracking-tight">
    <Image src="/edupulse-mark.png" width={34} height={34} alt="" unoptimized className="rounded-full grayscale" />
    EduPulse
  </div>;

  const recoveryLink = getWebsiteLink("/forgot-password");
  const webLogin = getWebsiteLink("/login");

  if (!token) return (
    <main className="mobile-auth grid min-h-dvh place-items-center px-4 py-8">
      <section className="mobile-glass grid w-full max-w-md gap-3 rounded-[2rem] p-2.5">
        <div className="px-4 pt-3">{brand}</div>
        <div className="rounded-[1.5rem] border border-white bg-white/80 p-5 sm:p-7">
          <h1 className="text-3xl font-semibold tracking-tight">Student sign-in</h1>
          <p className="mt-2 text-sm text-muted-foreground">Use the account provided by your teacher.</p>
          <form onSubmit={signIn} className="mt-5 grid gap-4">
            <label className="grid gap-1 text-sm font-medium">Account email<input className={input} type="email" name="email" autoComplete="username" required /></label>
            <label className="grid gap-1 text-sm font-medium">Password<input className={input} type="password" name="password" autoComplete="current-password" required /></label>
            <Button type="submit" disabled={pending}>{pending ? "Signing in..." : "Sign in"}</Button>
          </form>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
            {recoveryLink && <a href={recoveryLink} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">Forgot password?</a>}
            {webLogin && <a href={webLogin} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">First-time setup or staff sign-in</a>}
          </div>
          {notice && <p role="status" className="mt-4 break-words text-sm text-destructive">{notice}</p>}
        </div>
      </section>
    </main>
  );

  const navigationView = view === "recordings" || view === "messages" || view === "notifications" || view === "payments" || view === "sessions" ? "more" : view;

  return (
    <main className="mx-auto grid max-w-3xl gap-4 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6">
      <header className="mobile-glass flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2">
        {brand}
        <span className="text-right text-xs font-medium text-muted-foreground">O/L Mathematics</span>
      </header>
      {view === "overview" ? <header className="mobile-hero rounded-[1.75rem] px-5 py-7 text-white">
        <BookOpen size={22} aria-hidden />
        <h1 className="mt-3 max-w-md text-3xl font-semibold tracking-tight sm:text-4xl">{headings[view]}</h1>
      </header> : <h1 className="pt-2 text-3xl font-semibold tracking-tight">{headings[view]}</h1>}
      {notice && <p role="status" className="break-words rounded-xl bg-red-100 p-3 text-sm text-red-900">{notice}</p>}
      {view === "videos" ? (
        <section className="grid gap-4">
          <FilterBar role="search" aria-label="Video lessons" submitLabel="Search" pending={pending} onSubmit={(event) => {
            event.preventDefault();
            void loadVideos(String(new FormData(event.currentTarget).get("q") ?? "").trim(), 1);
          }}>
            <FilterSearch label="Lesson title" maxLength={120} defaultValue={videoQuery} placeholder="Search by lesson title" />
          </FilterBar>
          {pending && <p role="status" className="text-sm">Loading videos…</p>}
          {!!videos?.driveItems.length && <LearningMaterials lessons={[]} recordings={[]} driveLessons={videos.driveItems.slice(0, videoLibraryPageSize)} />}
          {videos && (videos.items.length ? <div className="grid gap-3">{videos.items.slice(0, videoLibraryPageSize).map((lesson) =>
            <VideoLessonCard key={`${lesson.id}:${lesson.video_id}`} title={lesson.title} videoId={lesson.video_id} />)}</div> : !videos.driveItems.length && <EmptyState>No video lessons found.</EmptyState>)}
          {videos && (videoPage > 1 || Math.max(videos.items.length, videos.driveItems.length) > videoLibraryPageSize) &&
            <nav aria-label="Video library pages" className="flex flex-wrap items-center gap-2">
              {videoPage > 1 && <Button className={secondary} disabled={pending} onClick={() => loadVideos(videoQuery, videoPage - 1)}>Previous</Button>}
              <span className="text-sm">Page {videoPage}</span>
              {Math.max(videos.items.length, videos.driveItems.length) > videoLibraryPageSize && <Button className={secondary} disabled={pending} onClick={() => loadVideos(videoQuery, videoPage + 1)}>Next</Button>}
            </nav>}
        </section>
      ) : view === "papers" ? <StudentPapers token={token} onSessionExpired={expireSession} /> : view === "more" ? <section className="grid gap-3">
        {moreItems.map(({ view: next, icon: Icon }) => <button key={next} type="button" onClick={() => selectView(next)} className={`${panel} flex min-h-11 items-center gap-3 text-left font-semibold`}>
          <Icon size={18} aria-hidden />{headings[next]}<ChevronRight className="ml-auto" size={16} aria-hidden />
        </button>)}
        <Button disabled={pending} onClick={signOut} className="mt-2 w-fit border border-red-200 bg-red-100 text-red-900">Sign out</Button>
      </section> : view === "classes" || view === "recordings" || view === "messages" || view === "notifications" || view === "sessions" ? (
        <StudentActivity key={view} view={view} token={token} onSessionExpired={expireSession} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={pending} onClick={refresh} className={secondary}>Refresh workspace</Button>
            {view === "overview" && <Button disabled={pending} onClick={() => selectView("videos")}>Browse videos</Button>}
          </div>
          {dashboard?.records.length === 0 && <EmptyState>You have no batch enrolments yet.</EmptyState>}
          <div className="grid gap-4">{dashboard?.records.map((batch) => (
            <section key={batch.id} className={panel}>
              <h2 className="break-words text-lg font-semibold">{batch.title}</h2>
              {batch.overview.access === "RESTRICTED" && <div className="mt-2 grid gap-1"><StatusBadge tone="danger">Learning access restricted</StatusBadge><p className="text-sm text-muted-foreground">Contact your teacher about access.</p></div>}
              {view === "payments" && <PaymentList payments={batch.payments} />}
              {view === "overview" && <>
                {batch.nextClass && <div className="mt-3 grid gap-1 rounded-xl bg-muted p-3 text-sm">
                  <p className="font-semibold">{batch.nextClass.isLive ? "Class in progress" : "Next class"} · {batch.nextClass.title}</p>
                  <time dateTime={batch.nextClass.startsAt}>{dateTime.format(new Date(batch.nextClass.startsAt))}</time>
                  {batch.nextClass.url && <a className="mt-1 inline-flex min-h-11 w-fit items-center rounded-full bg-emerald-100 px-4 font-semibold text-emerald-900" href={batch.nextClass.url} target="_blank" rel="noreferrer">Join Zoom</a>}
                </div>}
                <StudentAttendance attendance={batch.attendance} />
                <LearningMaterials driveLessons={batch.driveLessons} lessons={batch.lessons} recordings={batch.recordings} classHistory={batch.classHistory} />
              </>}
            </section>
          ))}</div>
        </>
      )}
      <nav aria-label="Student workspace" className="mobile-nav fixed bottom-0 z-10 border-t border-border bg-white/90 pt-1.5 backdrop-blur-lg">
        <div className="mx-auto grid max-w-3xl grid-cols-5 gap-1 px-2">
          {tabItems.map(({ view: next, label, icon: Icon }) => <button key={next} type="button" onClick={() => selectView(next)}
            aria-current={navigationView === next ? "page" : undefined} disabled={pending}
            className={`grid min-h-12 min-w-0 place-content-center justify-items-center gap-0.5 rounded-xl text-[0.6875rem] font-semibold ${navigationView === next ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            <Icon size={18} aria-hidden />{label}
          </button>)}
        </div>
      </nav>
    </main>
  );
}

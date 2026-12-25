"use client";

import { useState, type FormEvent } from "react";
import { Button } from "../components/button";
import { demoAccounts, lessons, paper, pastResults, type DemoRole } from "./fixtures";

function isDemoRole(value: unknown): value is DemoRole {
  return typeof value === "string" && Object.hasOwn(demoAccounts, value);
}

const panel = "rounded-lg border border-border bg-card p-5 sm:p-6";
const initial = {
  published: true,
  submission: "EP-204.pdf",
  marks: null as number[] | null,
  released: false,
  paymentConfirmed: false,
  activity: ["Demo paper assigned to the Grade 11 cohort."],
};

type Store = typeof initial;

function parseMarks(data: FormData) {
  return paper.questions.map(({ maximum }, index) => {
    const text = String(data.get(`mark-${index}`) ?? "");
    if (!/^\d(?:\.\d{1,2})?$/.test(text) || Number(text) > maximum) {
      throw new Error(`Question ${index + 1} needs a mark between 0 and ${maximum}.`);
    }
    return Math.round(Number(text) * 100);
  });
}

export function DemoWorkspace({ initialRole }: { initialRole?: string }) {
  const [role, setRole] = useState<DemoRole | undefined>(isDemoRole(initialRole) ? initialRole : undefined);
  const [view, setView] = useState("Overview");
  const [store, setStore] = useState<Store>(initial);
  const [notice, setNotice] = useState("");
  const account = role ? demoAccounts[role] : undefined;
  const markingStatus = store.released ? "Released" : store.marks ? "Marked ? awaiting release" : "Ready for marking";
  const paymentStatus = store.paymentConfirmed ? "Confirmed" : "Unpaid ? in grace period";
  const metrics = role === "admin"
    ? [["Preview accounts", "4 roles"], ["Data source", "Synthetic records"], ["Activity", `${store.activity.length} sample events`]]
    : role === "marker"
      ? [["Assigned script", paper.code], ["Marking progress", markingStatus], ["Maximum mark", "5 marks"]]
      : role === "teacher"
        ? [["Weekly paper", paper.title], ["Marking progress", markingStatus], ["August payment", paymentStatus]]
        : [["Weekly paper", paper.title], ["Deadline", paper.deadline], ["Next class", "Simultaneous equations ? Saturday, 9:00 AM"]];
  const score = store.marks ? store.marks.reduce((sum, mark) => sum + mark, 0) : null;
  const results = score !== null && store.released
    ? [...pastResults, { title: paper.title, percent: score / 5 }]
    : pastResults;

  function changeRole(next: DemoRole | undefined) {
    setRole(next);
    setView("Overview");
    setNotice("");
  }

  function record(update: Partial<Store>, message: string) {
    setStore((current) => ({ ...current, ...update, activity: [message, ...current.activity] }));
    setNotice(message);
  }

  function mark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const marks = parseMarks(new FormData(event.currentTarget));
      record({ marks }, `Script ${paper.code} marked. Total ${marks.reduce((sum, value) => sum + value, 0) / 100} of 5.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Check the marks.");
    }
  }

  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-4 py-8 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <a href="/" className="text-xl font-bold text-primary">EduPulse</a>
        <p className="text-sm font-medium text-muted-foreground">Demo with synthetic data</p>
      </header>
      {!account ? (
        <section className="mt-8">
          <h1 className="text-3xl font-semibold tracking-tight">Choose a demo account</h1>
          <p className="mt-2 text-muted-foreground">Use a sample account to explore the workspace. No password is needed.</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {Object.entries(demoAccounts).map(([key, item]) => (
              <div key={key} className={panel}>
                <h2 className="text-lg font-semibold">{item.role}</h2>
                <p className="mt-1">{item.name}</p>
                <p className="mb-4 break-all text-sm text-muted-foreground">{item.email}</p>
                <Button onClick={() => changeRole(key as DemoRole)}>Continue as {item.role}</Button>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm"><strong>{account.name}</strong> · {account.role}</p>
            <Button onClick={() => changeRole(undefined)} className="border border-border bg-card text-primary">Switch account</Button>
          </div>
          <nav aria-label="Demo workspace" className="my-5 flex flex-wrap gap-2">
            {account.views.map((tab) => (
              <Button key={tab} aria-current={view === tab ? "page" : undefined} onClick={() => { setView(tab); setNotice(""); }}
                className={view === tab ? undefined : "border border-border bg-card text-primary"}>{tab}</Button>
            ))}
          </nav>
          {view === "Overview" && (
            <>
              <section className="rounded-lg bg-primary p-7 text-primary-foreground sm:p-11">
                <p className="text-sm opacity-90">Grade 11 Mathematics · 20 students</p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">
                  {role === "student" ? "Your study week" : role === "teacher" ? "Batch overview" : role === "marker" ? "Assigned scripts" : "Operations overview"}
                </h1>
              </section>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {metrics.map(([label, value]) => (
                  <section key={label} className={panel}>
                    <h2 className="font-semibold">{label}</h2>
                    <p className="mt-2">{value}</p>
                  </section>
                ))}
              </div>
            </>
          )}
          {view === "Exams" && (
            <section className={panel}>
              <h1 className="text-2xl font-semibold">Examinations</h1>
              <h2 className="mt-4 text-lg font-semibold">{paper.title}</h2>
              <p className="text-sm text-muted-foreground">{paper.deadline}</p>
              <ul className="my-4 list-inside list-decimal space-y-2">{paper.questions.map((question) => <li key={question.label}>{question.label}</li>)}</ul>
              {role === "student" && <>
                <p className="mb-3">Submission: {store.submission || "No sample submission"}</p>
                <Button disabled={!store.published || store.marks !== null} onClick={() => record({ submission: "EP-204-revision.pdf" }, "Sample PDF submitted for marking.")}>Submit sample PDF</Button>
              </>}
              {role === "teacher" && <>
                <p>Paper status: {store.published ? "Published" : "Draft"}</p>
                <p className="mb-3">Script {paper.code}: {store.released ? "Released" : store.marks ? "Ready to release" : "Awaiting marks"}</p>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={store.released} onClick={() => record({ published: !store.published }, store.published ? "Demo paper moved to draft." : "Demo paper published.")}>{store.published ? "Move to draft" : "Publish sample paper"}</Button>
                  <Button disabled={!store.published || score === null || store.released} onClick={() => record({ released: true }, "Demo result released to the student.")}>Release result</Button>
                </div>
              </>}
            </section>
          )}
          {view === "Marking" && (
            <section className={panel}>
              <h1 className="text-2xl font-semibold">Assigned scripts</h1>
              <h2 className="mb-4 mt-3 text-lg font-semibold">Script {paper.code}</h2>
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <h3 className="font-semibold">Marking scheme</h3>
                  <ol className="mt-3 list-inside list-decimal space-y-3">{paper.questions.map((item) => <li key={item.label}><strong>{item.label}</strong><p className="text-muted-foreground">{item.answer}</p></li>)}</ol>
                </div>
                <form onSubmit={mark} className="space-y-3">
                  {paper.questions.map((item, index) => <label key={item.label} className="flex items-center justify-between gap-4">
                    <span>Question {index + 1} (max {item.maximum})</span>
                    <input name={`mark-${index}`} required inputMode="decimal" disabled={store.released} defaultValue={store.marks ? store.marks[index] / 100 : undefined}
                      className="min-h-11 w-24 rounded-lg border border-border px-3 focus-visible:outline-2 focus-visible:outline-ring" />
                  </label>)}
                  <Button type="submit" disabled={store.released}>Save sample marks</Button>
                </form>
              </div>
            </section>
          )}
          {view === "Payments" && (
            <section className={panel}>
              <h1 className="text-2xl font-semibold">Payments</h1>
              <dl className="my-4 grid gap-4 sm:grid-cols-3">
                <div><dt className="text-sm text-muted-foreground">August instalment</dt><dd>LKR 2,500</dd></div>
                <div><dt className="text-sm text-muted-foreground">Status</dt><dd>{store.paymentConfirmed ? "Confirmed" : "Unpaid · in grace period"}</dd></div>
                <div><dt className="text-sm text-muted-foreground">Academic access</dt><dd>Active</dd></div>
              </dl>
              <p className="mb-4 text-sm">July payment · LKR 2,500 · confirmed</p>
              {role === "teacher" && <Button disabled={store.paymentConfirmed} onClick={() => record({ paymentConfirmed: true }, "Sample manual payment confirmed.")}>Confirm sample payment</Button>}
            </section>
          )}
          {view === "Progress" && (
            <section className={panel}>
              <h1 className="text-2xl font-semibold">Released results</h1>
              <ul className="mt-4 space-y-4">{results.map(({ title, percent }) => <li key={title}>
                <div className="flex justify-between gap-3"><span>{title}</span><strong>{Number(percent.toFixed(2))}%</strong></div>
                <progress aria-label={title} max={100} value={percent} className="mt-1 w-full accent-primary" />
              </li>)}</ul>
            </section>
          )}
          {view === "Learning" && (
            <section className={panel}>
              <h1 className="text-2xl font-semibold">Learning materials</h1>
              {lessons.map((lesson) => <details key={lesson.title} className="mt-4 rounded-lg border border-border p-4">
                <summary className="cursor-pointer font-semibold">{lesson.title}</summary>
                <p className="mt-2 text-sm text-muted-foreground">{lesson.detail}</p>
                <p className="mt-3">{lesson.explanation}</p><p className="mt-2 font-medium">{lesson.example}</p>
              </details>)}
            </section>
          )}
          {view === "Activity" && (
            <section className={panel}>
              <h1 className="text-2xl font-semibold">Demo activity</h1>
              <ul className="mt-4 divide-y divide-border">{store.activity.map((entry, index) => <li key={`${index}-${entry}`} className="py-3">{entry}</li>)}</ul>
            </section>
          )}
          <p role="status" className="mt-4 min-h-6 text-sm text-primary">{notice}</p>
        </>
      )}
    </main>
  );
}

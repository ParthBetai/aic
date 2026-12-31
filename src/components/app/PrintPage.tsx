"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/post-json";

/** At the foot of a page. AIC's own reports are written down when they leave the app. Other people print only what is theirs. */
export function PrintPage({ label, writesReports, failedText }: { label: string; writesReports: boolean; failedText: string }) {
  const path = usePathname();
  const [problem, setProblem] = useState("");
  // The report has a button of its own at the top, and nobody needs a form or a step on paper.
  if (path === "/reports" || /\/(new|edit|cohorts|wrap-up)$/.test(path)) return null;
  const print = async () => {
    const answer = writesReports && path.startsWith("/reports") ? await postJson("/api/reports/export", {}, failedText) : {};
    setProblem(answer.error ?? "");
    if (!answer.error) window.print();
  };
  return (
    <div className="page-foot screen-only">
      <button type="button" onClick={() => void print()}>
        {label}
      </button>
      <p role="alert">{problem}</p>
    </div>
  );
}

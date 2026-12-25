"use client";

import { useState } from "react";
import { Button } from "@edupulse/ui";
import { getApiClient } from "@/lib/api/client";

export function ConnectionCheck() {
  const [result, setResult] = useState("");
  const [pending, setPending] = useState(false);

  async function check() {
    setPending(true);
    setResult("Checking connection...");
    try {
      const client = getApiClient();
      if (!client) {
        setResult("The EduPulse server address has not been configured.");
        return;
      }
      const status = await client.status(AbortSignal.timeout(8000));
      setResult(`Connected to EduPulse API v${status.apiVersion}.`);
    } catch {
      setResult("Could not reach EduPulse. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-6">
      <Button disabled={pending} onClick={check}>Check connection</Button>
      <p role="status" className="mt-3 text-sm text-muted-foreground">{result}</p>
    </div>
  );
}

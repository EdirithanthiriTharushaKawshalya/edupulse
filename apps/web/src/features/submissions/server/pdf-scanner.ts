import "server-only";

import { execFile } from "node:child_process";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

const exec = promisify(execFile);
const verdict = z.object({ verdict: z.enum(["clean", "infected"]) });

export async function verifyPdfBytes(bytes: Uint8Array<ArrayBuffer>, localAllowed: boolean) {
  const endpoint = process.env.EDUPULSE_PDF_SCANNER_URL;
  if (endpoint) {
    const url = new URL(endpoint);
    const key = process.env.EDUPULSE_PDF_SCANNER_TOKEN;
    if (url.protocol !== "https:" || url.username || url.password || url.hash || !key) return "unconfigured";
    const response = await fetch(url, {
      method: "POST", body: bytes, redirect: "error", cache: "no-store",
      headers: { "Content-Type": "application/pdf", Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(35000),
    });
    if (!response.ok) return "unavailable";
    const result = verdict.safeParse(await response.json());
    return result.success ? result.data.verdict : "unavailable";
  }
  if (!localAllowed || process.platform !== "win32" || process.env.NODE_ENV !== "development"
    || process.env.EDUPULSE_DEV_PDF_DEFENDER !== "true") return "unconfigured";

  const folder = await mkdtemp(join(tmpdir(), "edupulse-pdf-"));
  const file = join(folder, "scan.pdf");
  try {
    await writeFile(file, bytes, { flag: "wx", mode: 0o600 });
    const executable = join(process.env.ProgramFiles ?? "C:/Program Files", "Windows Defender", "MpCmdRun.exe");
    await exec(executable, ["-Scan", "-ScanType", "3", "-File", file, "-DisableRemediation"], {
      timeout: 35000, windowsHide: true,
    });
    return "clean";
  } catch {
    // Defender's legacy nonzero exit may indicate a scan error or malware. Leave the file in quarantine.
    return "unavailable";
  } finally {
    await unlink(file).catch(() => undefined);
    await rmdir(folder).catch(() => undefined);
  }
}

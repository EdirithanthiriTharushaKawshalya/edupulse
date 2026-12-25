import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { backupManifest, verifyBackupManifest } from "../../scripts/backup-manifest.mjs";

test("backup manifest detects missing or modified encrypted artifacts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "edupulse-backup-"));
  const artifact = join(dir, "synthetic.dump.age");
  try {
    await writeFile(artifact, "synthetic test fixture");
    const manifest = await backupManifest(dir);
    await expect(verifyBackupManifest(dir, manifest)).resolves.toBe(1);
    await writeFile(artifact, "modified test fixture ");
    await expect(verifyBackupManifest(dir, manifest)).rejects.toThrow("verification failed");
    await rm(artifact);
    await expect(verifyBackupManifest(dir, manifest)).rejects.toThrow("empty");
  } finally {
    await rm(artifact, { force: true });
    await rmdir(dir);
  }
});

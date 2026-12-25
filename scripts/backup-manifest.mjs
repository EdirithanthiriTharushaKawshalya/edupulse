import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

async function inspectBackup(root, directory = "", output = []) {
  const entries = await readdir(join(root, directory), { withFileTypes: true });
  entries.sort((a, b) => a.name < b.name ? -1 : a.name === b.name ? 0 : 1);
  for (const entry of entries) {
    const path = directory ? `${directory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await inspectBackup(root, path, output);
    } else {
      if (!entry.isFile()) throw new Error("Backup artifacts must be regular files or directories.");
      const checksum = createHash("sha256");
      let bytes = 0;
      for await (const chunk of createReadStream(join(root, path))) {
        checksum.update(chunk);
        bytes += chunk.length;
      }
      output.push({ path, bytes, sha256: checksum.digest("hex") });
    }
  }
  return output;
}

export async function backupManifest(root) {
  if (!(await lstat(root)).isDirectory()) throw new Error("A real backup directory is required.");
  const files = await inspectBackup(root);
  if (!files.length) throw new Error("The backup directory is empty.");
  return { version: 1, files };
}

export async function verifyBackupManifest(root, expected) {
  const actual = await backupManifest(root);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("Backup manifest verification failed.");
  return actual.files.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , action, root, manifest] = process.argv;
  try {
    if (action === "create" && root) console.log(JSON.stringify(await backupManifest(root), null, 2));
    else if (action === "verify" && root && manifest) {
      const files = await verifyBackupManifest(root, JSON.parse(await readFile(manifest, "utf8")));
      console.log(`Verified ${files} backup artifacts.`);
    } else throw new Error("Use create <artifact-directory> or verify <artifact-directory> <manifest-file>.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Backup manifest operation failed.");
    process.exitCode = 1;
  }
}

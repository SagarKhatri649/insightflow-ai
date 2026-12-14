// Compiles the deterministic evaluation tests into an OS temp directory and
// runs them with Node's built-in test runner. No dependencies beyond the
// project's existing TypeScript install; nothing is written inside the repo.

import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const outDir = path.join(os.tmpdir(), "insightflow-eval");
const tscPath = path.join(
  projectRoot,
  "node_modules",
  "typescript",
  "lib",
  "tsc.js",
);

rmSync(outDir, { recursive: true, force: true });

const compile = spawnSync(
  process.execPath,
  [
    tscPath,
    "tests/transcript.test.ts",
    "tests/chat-completion.test.ts",
    "tests/chat-context.test.ts",
    "tests/chat-request.test.ts",
    "tests/timestamps.test.ts",
    "tests/supadata-diagnostics.test.ts",
    "tests/supadata-rate-limit.test.ts",
    "lib/transcript.ts",
    "lib/chat-completion.ts",
    "lib/chat-context.ts",
    "lib/chat-request.ts",
    "lib/timestamps.ts",
    "lib/supadata-diagnostics.ts",
    "lib/supadata-rate-limit.ts",
    "--outDir",
    outDir,
    "--module",
    "commonjs",
    "--target",
    "es2022",
    "--moduleResolution",
    "node",
    "--strict",
    "--skipLibCheck",
    "--esModuleInterop",
    "--types",
    "node",
  ],
  { cwd: projectRoot, stdio: "inherit" },
);

if (compile.status !== 0) {
  process.exit(compile.status ?? 1);
}

const run = spawnSync(
  process.execPath,
  [
    "--test",
    path.join(outDir, "tests", "transcript.test.js"),
    path.join(outDir, "tests", "chat-completion.test.js"),
    path.join(outDir, "tests", "chat-context.test.js"),
    path.join(outDir, "tests", "chat-request.test.js"),
    path.join(outDir, "tests", "timestamps.test.js"),
    path.join(outDir, "tests", "supadata-diagnostics.test.js"),
    path.join(outDir, "tests", "supadata-rate-limit.test.js"),
  ],
  { cwd: projectRoot, stdio: "inherit" },
);

process.exit(run.status ?? 1);

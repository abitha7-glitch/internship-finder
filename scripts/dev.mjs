// Starts the API and the Vite dev server together, on Windows, macOS and Linux.
import { spawn } from "node:child_process";

const procs = [
  ["api", "node --watch server/src/index.js"],
  ["web", "npm run dev --prefix frontend"],
].map(([name, cmd]) => {
  const child = spawn(cmd, { shell: true, stdio: ["inherit", "pipe", "pipe"] });
  const tag = (/** @type {Buffer} */ chunk) =>
    chunk
      .toString()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => `[${name}] ${line}`)
      .join("\n") + "\n";
  child.stdout.on("data", (c) => process.stdout.write(tag(c)));
  child.stderr.on("data", (c) => process.stderr.write(tag(c)));
  child.on("exit", (code) => {
    console.log(`[${name}] exited with code ${code}`);
    stopAll();
  });
  return child;
});

function stopAll() {
  for (const p of procs) if (!p.killed) p.kill();
  process.exit();
}
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);

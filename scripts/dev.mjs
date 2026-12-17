import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backendDir = path.join(rootDir, "backend");
const frontendDir = path.join(rootDir, "frontend");

const isWin = process.platform === "win32";
const backendPython = isWin
  ? path.join(backendDir, ".venv", "Scripts", "python.exe")
  : path.join(backendDir, ".venv", "bin", "python");

function prefixPipe(stream, tag, out) {
  let buf = "";
  stream.on("data", (chunk) => {
    buf += chunk.toString();
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (line.length > 0) out.write(`[${tag}] ${line}\n`);
    }
  });
  stream.on("end", () => {
    if (buf.length > 0) out.write(`[${tag}] ${buf}\n`);
  });
}

console.log("Starting Naradmuni.ai Backend (:8000) and Frontend (:3000)...");

const backend = spawn(
  backendPython,
  ["-m", "uvicorn", "app.main:app", "--reload", "--port", "8000"],
  { cwd: backendDir, stdio: ["ignore", "pipe", "pipe"] }
);

const frontend = spawn(
  isWin ? "cmd.exe" : "npm",
  isWin ? ["/c", "npm run dev"] : ["run", "dev"],
  { cwd: frontendDir, stdio: ["ignore", "pipe", "pipe"] }
);

prefixPipe(backend.stdout, "backend", process.stdout);
prefixPipe(backend.stderr, "backend", process.stderr);
prefixPipe(frontend.stdout, "frontend", process.stdout);
prefixPipe(frontend.stderr, "frontend", process.stderr);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (isWin) {
    if (backend.pid) spawn("taskkill", ["/PID", String(backend.pid), "/T", "/F"], { stdio: "ignore" });
    if (frontend.pid) spawn("taskkill", ["/PID", String(frontend.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    backend.kill("SIGTERM");
    frontend.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 300);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

backend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[backend] exited with code ${code}`);
    shutdown(code ?? 1);
  }
});

frontend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[frontend] exited with code ${code}`);
    shutdown(code ?? 1);
  }
});

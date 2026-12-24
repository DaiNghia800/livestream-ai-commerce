// Gọi run-api-tests.sh mà không cần `sh` có sẵn trong PATH: trên Windows,
// PowerShell không thấy `sh`, nhưng Git for Windows luôn kèm theo nó.
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

function findSh() {
  if (process.platform !== "win32") return "sh";
  // <Git>/mingw64/libexec/git-core -> <Git>/bin/sh.exe
  const execPath = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim();
  const sh = path.resolve(execPath, "../../../bin/sh.exe");
  if (!existsSync(sh)) throw new Error(`Không tìm thấy ${sh}. Cần cài Git for Windows.`);
  return sh;
}

const child = spawn(
  findSh(),
  ["tests/postman/run-api-tests.sh", ...process.argv.slice(2)],
  { stdio: "inherit" }
);
// Ctrl+C tới cả script con: chờ nó tắt server xong rồi mới thoát.
process.on("SIGINT", () => {});
child.on("exit", (code) => process.exit(code ?? 1));

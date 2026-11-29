import { spawn } from "node:child_process";
const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
}
const port = Number(option("--port", "3000"));
const host = option("--host", "127.0.0.1");
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("Invalid development port");
const child = spawn(
  "python3",
  ["-m", "http.server", String(port), "--bind", host],
  { stdio: "inherit" },
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));

import { spawnSync } from "node:child_process";

const forwarded = process.argv.slice(2).filter((argument) => argument !== "--");
const result = spawnSync(
  "pnpm",
  ["--filter", "@weekly/desktop", "tauri", "build", ...forwarded],
  { stdio: "inherit" },
);

if (result.error) {
  console.error("Unable to start the Tauri build command.");
  process.exit(1);
}
process.exit(result.status ?? 1);

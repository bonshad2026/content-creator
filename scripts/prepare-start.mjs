import { existsSync } from "node:fs";

if (existsSync("web/index.html")) {
  await import("./build-ui.ts");
} else if (!existsSync("dist/public/index.html")) {
  throw new Error("Missing UI build. Use a complete release archive or run npm run build:ui from the source checkout.");
}

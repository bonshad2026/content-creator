#!/usr/bin/env bash
# Offline release contract: no GitHub writes, provider calls or deployment.
set -euo pipefail
[[ $# == 1 ]] || { echo 'Usage: check-release.sh content-creator-<version>.tar.gz' >&2; exit 1; }
archive="$(realpath "$1")"
name="$(basename "$archive")"
[[ "$name" == content-creator-*.tar.gz ]] || { echo 'Unexpected asset name' >&2; exit 1; }
(cd "$(dirname "$archive")" && sha256sum -c "$name.sha256")
test_dir="$(mktemp -d)"
app_pid=''
cleanup() {
  if [[ -n "$app_pid" ]]; then kill "$app_pid" 2>/dev/null || true; wait "$app_pid" 2>/dev/null || true; fi
  rm -rf -- "$test_dir"
}
trap cleanup EXIT
tar -xzf "$archive" -C "$test_dir"
test -f "$test_dir/server.js"
test -f "$test_dir/node_modules/express/package.json"
test -f "$test_dir/dist/public/index.html"
test ! -e "$test_dir/dist/public/draft-test.html"
test ! -e "$test_dir/web"
test ! -e "$test_dir/.env"
test ! -e "$test_dir/node_modules/typescript"
cd "$test_dir"
node --input-type=module -e '
  import assert from "node:assert/strict";
  import fs from "node:fs";
  import {execFileSync} from "node:child_process";
  import {ffmpegPath} from "./src/media/ffmpeg-path.js";
  assert.equal(process.platform,"linux");
  assert.equal(process.versions.node.split(".")[0],"22");
  assert.match(fs.readFileSync("/etc/os-release","utf8"),/VERSION_CODENAME=bookworm/);
  execFileSync(ffmpegPath,["-version"],{stdio:"ignore"});
  const html=fs.readFileSync("dist/public/index.html","utf8");
  for(const [,asset] of html.matchAll(/(?:src|href)="(ui\/[^"?]+)"/g)) assert(fs.existsSync("dist/public/"+asset),asset);
'
NODE_ENV=production PORT=3001 BASE_URL=/creator DATA_DIR="$test_dir/runtime-data" \
  env -u APP_EDITION -u GAPGPT_API_KEY -u KAVENEGAR_API_KEY -u KAVENEGAR_TEMPLATE \
  node server.js >"$test_dir/startup.log" 2>&1 &
app_pid=$!
node --input-type=module -e '
  import assert from "node:assert/strict";
  let ready=false;
  for(let i=0;i<60;i++){
    try{const r=await fetch("http://127.0.0.1:3001/creator/api/health");if(r.ok){assert.equal((await r.json()).ok,true);ready=true;break;}}catch{}
    await new Promise(r=>setTimeout(r,500));
  }
  assert(ready,"Archive did not start under the full /creator prefix");
  const root=await fetch("http://127.0.0.1:3001/creator",{redirect:"manual"});
  assert.equal(root.status,301);assert.equal(root.headers.get("location"),"/creator/");
  const page=await fetch("http://127.0.0.1:3001/creator/");assert.equal(page.status,200);
  const html=await page.text();
  for(const [,asset] of html.matchAll(/(?:src|href)="(ui\/[^"?]+)"/g)){
    assert.equal((await fetch("http://127.0.0.1:3001/creator/"+asset)).status,200);
  }
  assert.equal((await fetch("http://127.0.0.1:3001/creator/api/content/catalog")).status,401);
  assert.equal((await fetch("http://127.0.0.1:3001/creator/api/auth/send",{method:"POST"})).status,503);
  assert.equal((await fetch("http://127.0.0.1:3001/api/health")).status,404);
' || { cat "$test_dir/startup.log" >&2; exit 1; }
test -d "$test_dir/runtime-data/content-templates/assets"
npm run prestart
echo 'Release archive: checksum, root layout, Linux/Node 22, production dependencies, ffmpeg, DATA_DIR and full /creator routing passed.'

#!/usr/bin/env bash
# Run only against an ephemeral Web profile, never the operator's DSH home.
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")/.."
root=$PWD
if [[ $# == 0 ]]; then
  base="$HOME/workspace/dsh-prismlens"
  modules=${PL_DSH_MODULES:-"$base/host-runtime/node_modules"}
  [[ $modules = /* && -f "$modules/@deepseek-ai/dsh/lib/bin.js" && -x "$modules/node-linux-x64/bin/node" ]] || { echo 'Set PL_DSH_MODULES to your isolated Linux DSH test installation' >&2; exit 2; }
  [[ -x "$modules/.bin/pnpm" || -x /usr/local/bin/pnpm || -x /usr/bin/pnpm || -x /bin/pnpm ]] || { echo 'Missing pnpm on isolated PATH' >&2; exit 2; }
  mkdir -p "$base/host" "$base/qa"
  run=$(mktemp -d "$base/host/XXXXXXXX")
  mkdir "$run/h" "$run/t" "$run/work"
  # Chromium uses short Unix-domain socket names. Keep its temporary path short.
  exec env -i HOME="$run/h" DSH_HOME="$run/h/.dsh" TMPDIR="$run/t" \
    PATH="$modules/node-linux-x64/bin:$modules/.bin:/usr/local/bin:/usr/bin:/bin" \
    PL_DIR="$run" PL_QA="$base/qa" PL_MODULES="$modules" \
    CI=true LANG=C.UTF-8 NO_COLOR=1 DSH_TELEMETRY_DISABLED=1 \
    DEEPSEEK_BASE_URL=http://127.0.0.1:1/anthropic \
    npm_config_offline=true npm_config_update_notifier=false npm_config_audit=false \
    npm_config_registry=http://127.0.0.1:1/ COREPACK_ENABLE_NETWORK=0 \
    HTTP_PROXY=http://127.0.0.1:1 HTTPS_PROXY=http://127.0.0.1:1 \
    NO_PROXY=127.0.0.1,localhost,::1 NODE_USE_ENV_PROXY=1 \
    bash scripts/host.sh --isolated
fi

run=$PL_DIR
[[ $1 == --isolated && $run == */workspace/dsh-prismlens/host/???????? &&
   $HOME == "$run/h" && $DSH_HOME == "$run/h/.dsh" && -O "$run" && ! -L "$run" ]] || exit 2
pkg="$root/build/dsh-prismlens-0.7.3.tgz"
name=dsh-prismlens
profile=prismlens-check
cli="$PL_MODULES/@deepseek-ai/dsh/lib/bin.js"
[[ -f "$pkg" && -f "$cli" && -f "$root/scripts/e2e.mjs" ]] || {
  echo "Missing built package, DSH runtime or scripts/e2e.mjs" >&2
  exit 2
}
cd "$run/work"
dsh() { node "$cli" "$@"; }
redact() { sed -u -E 's/(token=|Bearer )[^[:space:]]+/\1[redacted]/g'; }
server=''
mock=''
installed=0
cleanup() {
  status=$?
  trap - EXIT
  if [[ -n $server ]]; then
    kill -TERM "$server" 2>/dev/null || true
    for _ in {1..60}; do
      kill -0 "$server" 2>/dev/null || break
      sleep .1
    done
    if kill -0 "$server" 2>/dev/null; then
      kill -KILL "$server" 2>/dev/null || true
    fi
    wait "$server" 2>/dev/null || true
  fi
  if [[ -f "$run/web.log" ]]; then
    if ((status)); then tail -20 "$run/web.log" | redact >&2 || true; fi
    : > "$run/web.log"
  fi
  if [[ -n $mock ]]; then kill "$mock" 2>/dev/null || true; wait "$mock" 2>/dev/null || true; fi
  cd "$run/work"
  if ((installed)); then
    if dsh plugin --profile "$profile" remove "$name" > "$run/remove.log" 2>&1 &&
       dsh --profile "$profile" --dump-config > "$run/after.yml" &&
       ! grep -Fq "# == $name" "$run/after.yml" &&
       ! grep -Fq '"dsh-prismlens"' "$DSH_HOME/profiles/$profile/package.json"; then
      echo 'PASS isolated plugin uninstalled'
    else
      tail -20 "$run/remove.log" | redact >&2 || true
      echo 'FAIL uninstall' >&2
      status=1
    fi
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
echo "Isolated run $run"
version=$(node -p 'require(process.env.PL_MODULES+"/@deepseek-ai/dsh/package.json").version')
[[ $version == 0.3.0-rc.4 ]] || exit 2
echo "DSH $version, node $(node -v), pnpm $(pnpm --version)"
dsh --profile "$profile" --from-default-profile web --dump-config > "$run/before.yml"
dsh plugin --profile "$profile" add "$pkg" > "$run/install.log" 2>&1 || {
  tail -20 "$run/install.log" | redact >&2
  exit 1
}
installed=1
dsh --profile "$profile" --dump-config > "$run/installed.yml"
grep -Fxq "# == $name" "$run/installed.yml"
echo 'PASS local archive installed and profile layer present'
node "$root/scripts/mock.mjs" > "$run/mock.log" 2>&1 &
mock=$!
for i in {1..100}; do [[ -s "$run/local-url" ]] && break; sleep .1; done
export DEEPSEEK_BASE_URL=$(<"$run/local-url")
[[ $DEEPSEEK_BASE_URL == http://127.0.0.1:*/anthropic ]] || exit 5
export DEEPSEEK_API_KEY=synthetic-isolated-fixture
export PL_MOCK=1
node "$cli" --profile "$profile" --host 127.0.0.1 --port 0 --no-open \
  </dev/null > "$run/web.log" 2>&1 &
server=$!
url=''
for _ in {1..240}; do
  kill -0 "$server" 2>/dev/null || break
  url=$(grep -Eom1 'http://127\.0\.0\.1:[0-9]+/\?token=[a-zA-Z0-9._~%+-]+' "$run/web.log" || true)
  [[ -z $url ]] || break
  sleep .25
done
[[ -n "$url" ]] || { echo 'Missing Web login URL' >&2; exit 1; }
origin=$(printf '%s' "$url" | cut -d '?' -f1)
code=$(curl -sS --max-time 8 -o /dev/null --write-out '%{http_code}' "$origin")
[[ $code == 401 ]] || { echo "Expected 401, got $code" >&2; exit 1; }
echo 'PASS loopback host refused unauthenticated access'
cd "$root"
PL_URL="$url" node scripts/e2e.mjs 2>&1 | redact
grep -q 'PASS safe prompt' "$run/mock.log"
echo 'PASS browser checks'

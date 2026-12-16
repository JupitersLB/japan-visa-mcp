#!/usr/bin/env bash
# Rehearse the actual privileged step offline, with a recording publisher and public API doubles.
set -euo pipefail
script=$(yq -er '.jobs.publish.steps[] | select(.id == "publish_registry") | .run' .github/workflows/registry.yml)
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
cp server.json "$sandbox/expected.json"
cd "$sandbox"
cat > mcp-publisher <<'STUB'
#!/usr/bin/env bash
set -eu
echo "$*" >> calls
case "$*" in
  'validate server.json') cmp expected.json server.json ;;
  'login github-oidc') test "$SCENARIO" != denied ;;
  'publish --skip-existing server.json') test "$SCENARIO" != lost ;;
  *) exit 1 ;;
esac
STUB
cat > curl <<'STUB'
#!/usr/bin/env bash
set -eu
version=$(jq -r .version expected.json)
case "${!#}" in
  https://registry.npmjs.org/japan-visa-mcp)
    [[ "$SCENARIO" != superseded ]] || version=other
    jq -n --arg v "$version" '{"dist-tags": {latest: $v}}'
    exit ;;
  */versions/latest) [[ "$SCENARIO" != stale ]] || version=other ;;
  */versions/"$version") [[ "$SCENARIO" != conflict ]] || version=other ;;
  *) exit 1 ;;
esac
jq --arg v "$version" --arg scenario "$SCENARIO" '{
  server: (.version = $v),
  _meta: {"io.modelcontextprotocol.registry/official": {status: "active", isLatest: ($scenario != "inactive")}}
}' expected.json
STUB
printf '#!/usr/bin/env bash\nexit 0\n' > sleep
chmod +x mcp-publisher curl sleep

for scenario in current lost denied superseded conflict stale inactive; do
  : > calls
  status=0
  env -i PATH="$sandbox:$PATH" HOME="$sandbox" SCENARIO="$scenario" MANIFEST="$(base64 < expected.json)" \
    bash -eo pipefail -c "$script" > result.log 2>&1 || status=$?
  case "$scenario" in
    current|lost) test "$status" = 0 && grep -q 'Verified .* and latest' result.log || exit 1 ;;
    *) test "$status" != 0 ;;
  esac
  expected='validate server.json'
  if [[ "$scenario" != superseded ]]; then
    expected+=$'\nlogin github-oidc'
    if [[ "$scenario" != denied ]]; then expected+=$'\npublish --skip-existing server.json'; fi
  fi
  test "$(cat calls)" = "$expected"
  echo "Passed Registry rehearsal ($scenario)"
done

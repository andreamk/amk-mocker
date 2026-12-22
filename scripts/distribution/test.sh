#!/usr/bin/env bash
# Run the shipped code from a clean extraction. Keep the cross-skill test outside the ZIP.
set -euo pipefail
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
unzip -q "$1" -d "$root"
mkdir -p "$root/scripts/testing"
cp -R scripts/testing/tests "$root/scripts/testing/"
cd "$root"
for skill in amk-mocker amk-web-inspector; do
  npm audit --prefix "skills/$skill" --audit-level=moderate --ignore-scripts
  node "skills/$skill/bin/init.js" --install
  node "skills/$skill/bin/init.js"
done
node --test --test-reporter=tap skills/*/tests/*.test.js scripts/testing/tests/*.test.js | tee results.tap
grep -qx '# skipped 0' results.tap

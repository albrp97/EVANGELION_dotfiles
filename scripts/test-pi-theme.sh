#!/usr/bin/env bash
# Presentation only: never provision an agent or reset its runtime configuration.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
export HOME="$sandbox"
agent="$HOME/.pi/agent"
"$root/scripts/install-dotfiles.sh" --pi-only linux
python3 - "$agent" <<'PY'
import json, pathlib, sys
agent = pathlib.Path(sys.argv[1])
settings = json.loads((agent / 'settings.json').read_text())
assert settings['theme'] == 'eva-01'
assert not {'defaultProvider', 'defaultModel', 'defaultThinkingLevel'} & settings.keys(), 'Theme must not select models'
assert sorted(p.name for p in (agent / 'extensions').iterdir()) == ['eva-01.ts']
assert not (agent / 'skills').exists()
assert (agent / 'themes/eva-01.json').is_file()
PY
printf '%s\n' '{"defaultModel":"mine","terminal":{"hyperlinks":false},"other":42}' > "$agent/settings.json"
printf 'local runtime' > "$agent/extensions/eva-intelligence.ts"
"$root/scripts/install-dotfiles.sh" --pi-only macos
[[ $(<"$agent/extensions/eva-intelligence.ts") == 'local runtime' ]]
python3 - "$agent/settings.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
assert s['defaultModel'] == 'mine' and s['other'] == 42 and not s['terminal']['hyperlinks']
PY
echo 'PASS standalone Pi presentation and existing runtime preserved'

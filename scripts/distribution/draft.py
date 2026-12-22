"""Create an unpublished draft only from the tested main commit."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from package import build, SKILLS, skill_version

REPO = "andreamk/amk-mocker"
CLI = "1.12.2"


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def api(path):
    return json.loads(run("gh", "api", f"repos/{REPO}/{path}"))


def next_tag(now, existing):
    prefix = f"v{now.year}.{now.month}."
    numbers = [int(tag[len(prefix):]) for tag in existing
               if tag.startswith(prefix) and re.fullmatch(r"[1-9][0-9]*", tag[len(prefix):])]
    return prefix + str(max(numbers, default=0) + 1)


def release_tag():
    # Draft releases can reserve a version before GitHub creates the tag.
    tags = run("gh", "api", "--paginate", f"repos/{REPO}/tags?per_page=100",
               "--jq", ".[].name").splitlines()
    releases = run("gh", "api", "--paginate", f"repos/{REPO}/releases?per_page=100",
                   "--jq", ".[].tag_name").splitlines()
    return next_tag(datetime.now(timezone.utc), tags + releases)


def notes(tag, sha):
    if not re.fullmatch(r"[a-f0-9]{40}", sha):
        raise ValueError("Expected the full commit SHA")
    command = f"npx skills@{CLI} add {REPO}@{sha} --skill"
    rows = []
    for skill in SKILLS:
        text = (Path("skills") / skill / "SKILL.md").read_text(encoding="utf-8")
        rows.append(f"| `{skill}` | {skill_version(text)} |")
    versions = "\n".join(rows)
    return f"""## Included skills

| Skill | Version |
| --- | --- |
{versions}

## Install in this project

Check the Immutable badge and the [source commit](https://github.com/{REPO}/commit/{sha}) before installing.

All five skills

```sh
{command} {' '.join(SKILLS)}
```

Mocker and Web Inspector only

```sh
{command} {' '.join(SKILLS[:2])}
```

To verify the attached ZIP with GitHub CLI before extraction, run

```sh
gh release verify {tag} -R {REPO}
gh release verify-asset {tag} amk-mocker.zip -R {REPO}
```
"""


def draft(expected=None):
    sha = run("git", "rev-parse", "HEAD")
    main = api("branches/main")
    if run("git", "status", "--porcelain") or main["commit"]["sha"] != sha:
        raise SystemExit("Run from a clean checkout of the current main commit")
    if not api("immutable-releases")["enabled"]:
        raise SystemExit("Enable immutable releases first")
    if not main["protected"] or not api("branches/develop")["protected"]:
        raise SystemExit("Protect main and develop first")
    tag = release_tag()
    if expected is not None and expected != tag:
        raise SystemExit(f"Expected {expected}, but the next release is {tag}")
    runs = api("actions/workflows/distribution.yml/runs?"
               f"branch=main&event=push&head_sha={sha}&per_page=1")["workflow_runs"]
    if not runs or runs[0]["conclusion"] != "success" or runs[0]["head_sha"] != sha:
        raise SystemExit("Security Checks must pass on the push to main first")
    with tempfile.TemporaryDirectory() as root:
        asset = Path(root) / "amk-mocker.zip"
        local = Path(root) / "local.zip"
        build(local)
        run("gh", "run", "download", str(runs[0]["id"]), "-R", REPO,
            "-n", "tested-distribution", "-D", root)
        if asset.is_symlink() or asset.read_bytes() != local.read_bytes():
            raise SystemExit("The tested artifact differs from the local build")
        print(run("gh", "release", "create", tag, str(asset), "-R", REPO, "--draft",
                  "--target", sha, "--title", f"AMK Mocker {tag}", "--notes", notes(tag, sha)))


if __name__ == "__main__":
    if len(sys.argv) > 2:
        raise SystemExit("Usage: python3 -B scripts/distribution/draft.py [vYYYY.M.N]")
    draft(*sys.argv[1:])

"""Create an unpublished draft only from the tested main commit."""
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from package import build, SKILLS

REPO = "andreamk/amk-mocker"
CLI = "1.12.2"


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def api(path):
    return json.loads(run("gh", "api", f"repos/{REPO}/{path}"))


def notes(tag, sha):
    if not re.fullmatch(r"[a-f0-9]{40}", sha):
        raise ValueError("Expected the full commit SHA")
    command = f"npx skills@{CLI} add {REPO}@{sha} --skill"
    return f"""## Install in this project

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


def draft(tag):
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
        raise SystemExit("Use a release tag such as v2.1.2")
    sha = run("git", "rev-parse", "HEAD")
    main = api("branches/main")
    if run("git", "status", "--porcelain") or main["commit"]["sha"] != sha:
        raise SystemExit("Run from a clean checkout of the current main commit")
    if not api("immutable-releases")["enabled"]:
        raise SystemExit("Enable immutable releases first")
    if not main["protected"] or not api("branches/develop")["protected"]:
        raise SystemExit("Protect main and develop first")
    if any(ref["ref"] == f"refs/tags/{tag}" for ref in api(f"git/matching-refs/tags/{tag}")):
        raise SystemExit("Use a new tag")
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
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 -B scripts/distribution/draft.py vMAJOR.MINOR.PATCH")
    draft(sys.argv[1])

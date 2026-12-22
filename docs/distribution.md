# Distribution and releases

## Configure GitHub

1. Protect maintainer accounts with passkeys or security keys. Review repository access and restrict write tokens. Keep Actions read-only by default, secret scanning and push protection enabled.
2. Enable the dependency graph, Dependabot alerts and security updates, private vulnerability reporting and immutable releases. Use the CodeQL workflow in this repository for advanced setup.
3. Run Distribution on a pull request and confirm the check names. Import [the branch ruleset](../.github/branch-rules.json) in Settings → Rules → Rulesets. It requires pull requests, resolved conversations and GitHub Actions checks on `develop` and `main`, and blocks deletion and force pushes. It allows a solo maintainer to merge. Require an independent approval when another reviewer is available. Review the CodeQL alerts separately or enable a code scanning merge rule.
4. Review changes to skill instructions, scripts, workflows and dependency locks before merging. Check what new commands run, what data they receive and where they connect. Review Dependabot changes the same way.

The weekly job checks search metadata for the five names on skills.sh. A failure may indicate another publisher, an API error or a legitimate fork. Review the source before reporting a suspected copy. Results cover only the listings returned by search. The job never installs the listed skills.

## README badges

The Distribution badge links to GitHub Actions. The OpenSSF Scorecard badge links to the latest public assessment of this repository. The [Scorecard workflow](../.github/workflows/scorecard.yml) publishes results on pushes to `develop`, weekly and after branch protection rule changes. It runs only on the default branch. Check the publication step if the score does not update.

## Test the ZIP

Run from the repository root on Linux with Bash, Python 3.11+, Git, unzip, Node.js, npm and Chromium system libraries. Use a fresh destination. The builder includes tracked skill files only. Stage new files before checking them locally.

```sh
python3 -B -m unittest discover -s scripts/distribution
out=$(mktemp -d)
python3 scripts/distribution/package.py "$out/amk-mocker.zip"
bash scripts/distribution/test.sh "$out/amk-mocker.zip"
```

The builder checks skill names, file types, npm version pins and registry integrity fields. The lockfile permits the optional macOS package `fsevents` to declare an install script. Setup disables lifecycle scripts for every package. Keep the parse5 override until Cheerio accepts a patched release directly.

## Publish

1. Review the changelog, skill versions and the Vercel CLI version in `scripts/distribution/draft.py`. Merge through `develop` into `main`. Wait for the Distribution push run on that exact commit. Investigate any security alerts.
2. From a clean checkout of that commit, authenticate GitHub CLI with a maintainer account. Run `python3 -B scripts/distribution/draft.py v2.1.2` with the intended new version. This creates an unpublished draft. It checks repository settings, requires a successful run and compares the downloaded ZIP byte for byte with the local build. If the artifact expired, rerun the workflow on the same commit.
3. Verify the draft target, new tag, attached ZIP and installation commands against the reviewed commit. Add release highlights. Confirm immutability is still enabled before publishing. GitHub locks the tag and assets upon publication and generates the [release attestation](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases).
4. Download the published asset and follow [the verification steps](../README.md#download-the-zip). Update the separately maintained website prompt, terminal commands and ZIP link from this release. Check both installation methods in a clean project. Leave the previous release available for users who need to roll back.

If a release is unsafe, stop recommending it, publish a security advisory and issue a corrected version under a new tag. Investigate affected accounts and revoke exposed credentials.

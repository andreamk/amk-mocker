from datetime import date
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import draft
from monitor import alternatives
from package import build, check_file, SKILLS, skill_version


class PackageTests(unittest.TestCase):
    def test_identical_builds_contain_the_five_skills(self):
        with tempfile.TemporaryDirectory() as root:
            one, two = (Path(root) / name for name in ("one.zip", "two.zip"))
            build(one)
            build(two)
            self.assertEqual(one.read_bytes(), two.read_bytes())
            with ZipFile(one) as archive:
                self.assertIsNone(archive.testzip())
                self.assertEqual({name.split("/")[1] for name in archive.namelist()}, set(SKILLS))

    def test_reject_unexpected_files(self):
        for name, mode, data in [
            ("amk-extra/SKILL.md", "100644", b"text"),
            ("amk-mocker/node_modules/test/index.js", "100644", b"text"),
            ("amk-mocker/bin/init.js", "120000", b"target"),
            ("amk-mocker/bin/init.js", "100755", b"text"),
            ("amk-mocker/bin/init.js", "100644", b"MZ\0"),
            ("amk-mocker/bin/other.exe", "100644", b"text"),
            ("amk-web-inspector/.skill-state/data/sessions/a.json", "100644", b"{}"),
            ("amk-mocker/SKILL.md", "100644", b"---\nname: wrong\n"),
            ("amk-mocker/package.json", "100644", b'{"scripts":{"postinstall":"demo"}}'),
            ("amk-mocker/package.json", "100644", b'{"dependencies":{"demo":"*"}}'),
        ]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                check_file("skills/" + name, mode, data)

    def test_reject_lockfile_changes(self):
        name = "skills/amk-mocker/package-lock.json"
        for change in ({"integrity": ""}, {"resolved": "https://example.org/package.tgz"},
                       {"hasInstallScript": True}):
            lock = json.loads(Path(name).read_bytes())
            lock["packages"]["node_modules/cheerio"].update(change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                check_file(name, "100644", json.dumps(lock).encode())


class DraftTests(unittest.TestCase):
    sha = "a" * 40

    def exercise(self, *, immutable=True, protected=True, status="success", modified=False, tag=False):
        def api(path):
            if path.startswith("branches/"):
                return {"commit": {"sha": self.sha}, "protected": protected}
            if path == "immutable-releases":
                return {"enabled": immutable}
            if path.startswith("actions/workflows/"):
                self.assertIn(f"branch=main&event=push&head_sha={self.sha}", path)
                return {"workflow_runs": [{"id": 10, "conclusion": status, "head_sha": self.sha}]}
            self.fail(path)

        def run(*args):
            if args[:2] == ("git", "rev-parse"):
                return self.sha
            if args[:2] == ("git", "status"):
                return ""
            if args[:3] == ("gh", "api", "--paginate"):
                if args[-1] == ".[].name":
                    return "v2026.12.1" if tag else ""
                self.assertEqual(args[-1], ".[].tag_name")
                return ""
            if args[:3] == ("gh", "run", "download"):
                asset = Path(args[-1]) / "amk-mocker.zip"
                if modified:
                    asset.write_bytes(b"changed")
                else:
                    build(asset)
                return ""
            self.assertEqual(args[:3], ("gh", "release", "create"))
            self.calls.append(args)
            return "draft"

        with patch.object(draft, "api", api), patch.object(draft, "run", run), patch("builtins.print"):
            with patch.object(draft, "datetime") as clock:
                clock.now.return_value = date(2026, 12, 22)
                draft.draft("v2026.12.1")

    def setUp(self):
        self.calls = []

    def test_monthly_counter(self):
        tags = ["v2026.12.2", "v2026.12.10", "v2026.12.4", "v2026.12.12-rc1", "v2026.1.2"]
        self.assertEqual(draft.next_tag(date(2026, 12, 22), tags), "v2026.12.11")
        self.assertEqual(draft.next_tag(date(2027, 1, 1), tags), "v2027.1.1")
        self.assertEqual(draft.next_tag(date(2026, 1, 4), tags), "v2026.1.3")

    def test_unpublished_draft_reserves_a_version(self):
        with patch.object(draft, "datetime") as clock, patch.object(draft, "run") as run:
            clock.now.return_value = date(2026, 12, 22)
            run.side_effect = ["v2026.12.1", "v2026.12.1\nv2026.12.2"]
            self.assertEqual(draft.release_tag(), "v2026.12.3")

    def test_version_must_be_unique_and_in_metadata(self):
        for body in ('', '  version: "1.0"', '  version: "1.0.0"\n  version: "2.0.0"',
                     '  version: "01.0.0"', 'other:\n  version: "1.2.3"'):
            with self.subTest(body=body), self.assertRaises(ValueError):
                skill_version(f'---\nmetadata:\n{body}\n---\n  version: "1.2.3"')

    def test_release_gates(self):
        for options in ({"immutable": False}, {"protected": False}, {"status": "failure"},
                        {"tag": True}, {"modified": True}):
            with self.subTest(options=options), self.assertRaises(SystemExit):
                self.exercise(**options)
            self.assertFalse(self.calls)

    def test_draft_only_with_pinned_commands(self):
        self.exercise()
        args, = self.calls
        self.assertIn("--draft", args)
        self.assertEqual(args[args.index("--target") + 1], self.sha)
        notes = args[args.index("--notes") + 1]
        self.assertIn(f"skills@{draft.CLI} add {draft.REPO}@{self.sha} --skill " + " ".join(SKILLS), notes)
        self.assertNotIn("*", notes)
        self.assertEqual(args[3], "v2026.12.1")
        for skill in SKILLS:
            text = Path(f"skills/{skill}/SKILL.md").read_text()
            version = text.split('  version: "')[1].split('"')[0]
            self.assertEqual(notes.count(f"| `{skill}` | {version} |"), 1)


class ListingTests(unittest.TestCase):
    def test_flags_only_other_sources_with_matching_names(self):
        items = [
            {"name": "amk-mocker", "source": "AndreaMK/amk-mocker"},
            {"name": "amk-mocker", "source": "other/one"},
            {"name": "AMK-MOCKER", "id": "other/two/amk-mocker"},
            {"name": "different", "source": "other/three"},
        ]
        self.assertEqual(alternatives("amk-mocker", {"skills": items}), {"other/one", "other/two"})

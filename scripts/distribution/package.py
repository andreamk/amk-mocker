"""Validate the tracked skill tree and produce the same ZIP on every runner."""
import json
from pathlib import Path
import re
import subprocess
import sys
from zipfile import ZipFile, ZipInfo

SKILLS = ("amk-mocker", "amk-web-inspector", "amk-web-content",
          "amk-dom-inspector", "amk-capture-screenshot")
RUNTIMES = SKILLS[:2]
RUNTIME_FILE = re.compile(
    r"bin/(?:[a-z-]+/)*[a-z-]+\.js|tests/[a-z.-]+\.js|modes/[a-z_-]+\.md|"
    r"package(?:-lock)?\.json|templates/[a-z.-]+\.(?:json|md)|viewer-ui/[a-z-]+\.(?:css|html|js)"
)


def skill_version(text):
    """Read the quoted metadata.version used in each skill's front matter."""
    header, end, _ = text.partition("\n---\n")
    lines = header.splitlines()
    if not end or lines.count("metadata:") != 1:
        raise ValueError("Expected a metadata block in SKILL.md")
    versions = []
    for line in lines[lines.index("metadata:") + 1:]:
        if line and not line.startswith(" "):
            break
        if line.startswith("  version:"):
            versions.append(line)
    if len(versions) != 1 or not re.fullmatch(r'  version: "(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}"', versions[0]):
        raise ValueError("Expected one quoted MAJOR.MINOR.PATCH in metadata.version")
    return versions[0].split('"')[1]


def check_file(name, mode, data):
    root, skill, path = name.split("/", 2)
    if root != "skills" or mode != "100644" or skill not in SKILLS:
        raise ValueError(f"Unexpected skill or file mode: {name}")
    if path not in ("LICENSE", "SKILL.md") and not (
        skill in RUNTIMES and RUNTIME_FILE.fullmatch(path)
    ):
        raise ValueError(f"Unexpected distribution path: {name}")
    if b"\0" in data or any(part.startswith(".") for part in path.split("/")):
        raise ValueError(f"Binary or hidden file: {name}")
    text = data.decode("utf-8")
    if path == "SKILL.md":
        if not text.startswith(f"---\nname: {skill}\n"):
            raise ValueError(f"Incorrect skill identity: {name}")
        skill_version(text)
    if path == "package.json":
        package = json.loads(text)
        if set(package.get("scripts", {})) - {"test"}:
            raise ValueError(f"Unexpected npm script: {name}")
        for group in ("dependencies", "overrides", "optionalDependencies", "devDependencies"):
            for key, version in package.get(group, {}).items():
                if not re.fullmatch(r"\d+\.\d+\.\d+", version):
                    raise ValueError(f"Unpinned dependency: {key}")
    if path == "package-lock.json":
        lock = json.loads(text)
        if lock.get("lockfileVersion") != 3 or not lock.get("packages", {}).get("", {}).get("dependencies"):
            raise ValueError(f"Invalid lockfile: {name}")
        for key, dep in lock["packages"].items():
            if not key:
                continue
            if not dep.get("resolved", "").startswith("https://registry.npmjs.org/") or not re.fullmatch(
                r"sha512-[A-Za-z0-9+/]{86}==", dep.get("integrity", "")
            ):
                raise ValueError(f"Untrusted dependency source or missing SHA-512: {key}")
            darwin_optional = (key == "node_modules/fsevents" and dep.get("optional") is True
                               and dep.get("os") == ["darwin"])
            if dep.get("hasInstallScript") and not darwin_optional:
                raise ValueError(f"Review new dependency install script: {key}")


def build(output):
    files = {}
    entries = subprocess.check_output(["git", "ls-files", "--stage", "-z", "--", "skills"])
    for entry in entries.decode().split("\0"):
        if not entry:
            continue
        metadata, name = entry.split("\t", 1)
        mode, _, stage = metadata.split()
        path = Path(name)
        if stage != "0" or path.is_symlink() or not path.is_file():
            raise ValueError(f"Invalid tracked file: {name}")
        data = path.read_bytes()
        check_file(name, mode, data)
        files[name] = data
    for skill in SKILLS:
        required = ["SKILL.md", "LICENSE"]
        if skill in RUNTIMES:
            required += ["bin/init.js", "package.json", "package-lock.json"]
        for path in required:
            if f"skills/{skill}/{path}" not in files:
                raise ValueError(f"Missing {skill}/{path}")
    with ZipFile(output, "x") as archive:
        for name, data in sorted(files.items()):
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)


if __name__ == "__main__":
    build(sys.argv[1])

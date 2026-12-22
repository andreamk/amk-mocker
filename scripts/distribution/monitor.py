"""Check public search metadata only. Never download a skill or follow a listing."""
import json
from urllib.request import urlopen

from draft import REPO
from package import SKILLS


def alternatives(name, results):
    sources = set()
    for item in results["skills"]:
        if item["name"].casefold() != name:
            continue
        source = item.get("source") or item["id"].rsplit("/", 1)[0]
        if source.casefold() != REPO:
            sources.add(source)
    return sources


if __name__ == "__main__":
    matches = {}
    for skill in SKILLS:
        with urlopen(f"https://skills.sh/api/search?q={skill}", timeout=15) as response:
            sources = alternatives(skill, json.load(response))
        if sources:
            matches[skill] = sorted(sources)
    if matches:
        print("Review same-name listings: " + json.dumps(matches))
        raise SystemExit(1)
    print("No same-name listings from other sources in the returned results.")

"""Print the field names and types in a TikTok JSON or TXT export. Never prints values.

Usage: python tools/export_structure.py "path/to/export.zip or .json"

Works offline and uses only the standard library. Chats are skipped because
their field names contain other people's names. Read the output before sharing.
"""
import io
import json
import re
import sys
import zipfile
from collections import Counter

SKIP = re.compile(r"direct ?message|chat|tako|map$", re.I)
PLAIN_KEY = re.compile(r"[A-Za-z][A-Za-z &/()_-]{0,59}")
DATE = re.compile(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d")
# TXT exports: the only files this script opens.
TXT_FILES = {
    "Watch History.txt", "Like List.txt", "Favorite Videos.txt", "Searches.txt",
    "Comments.txt", "Share History.txt", "Reposts.txt", "Activity Summary.txt",
}
LABEL = re.compile(r"([A-Za-z][A-Za-z ()/_-]{0,59}):(?: (.*))?")
# A label must start this share of a file's lines, so words typed by a person
# (such as "Note: ..." in a comment) are not mistaken for one.
MIN_SHARE = 0.1
MAX_KEYS = 60  # larger objects are probably keyed by names or IDs


def load(path):
    if not zipfile.is_zipfile(path):
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    with zipfile.ZipFile(path) as z:
        entries = [i for i in z.infolist() if i.filename.lower().endswith(".json")]
        if not entries:
            return None
        with z.open(max(entries, key=lambda i: i.file_size)) as f:
            return json.loads(f.read().decode("utf-8-sig"))


def kind(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true/false"
    if isinstance(v, (int, float)):
        return "number"
    if v == "":
        return "text (empty)"
    return "text (YYYY-MM-DD HH:MM:SS)" if DATE.fullmatch(v) else "text"


def collect(v, path, out):
    if isinstance(v, dict):
        out.setdefault(path, set()).add("object" if v else "object (empty)")
        if len(v) > MAX_KEYS:
            out[path].add("fields hidden: too many")
            return
        for key, child in v.items():
            if not PLAIN_KEY.fullmatch(key) or re.search(r"\bwith\b", key, re.I):
                out.setdefault(path + ("<hidden field>",), set()).add("not shown")
            elif SKIP.search(key):
                out.setdefault(path + (key,), set()).add("skipped for privacy")
            else:
                collect(child, path + (key,), out)
    elif isinstance(v, list):
        out.setdefault(path, set()).add("list" if v else "list (empty)")
        for item in v:
            collect(item, path + ("[]",), out)
    else:
        out.setdefault(path, set()).add(kind(v))


def shape(value):
    """Describe a value's format without revealing it."""
    if not value:
        return "empty"
    m = re.fullmatch(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d( UTC)?", value)
    if m:
        return "YYYY-MM-DD HH:MM:SS" + (m[1] or "")
    m = re.fullmatch(r"https://www\.(tiktokv?\.com)/share/video/\d+/?", value)
    if m:
        return f"https://www.{m[1]}/share/video/<id>/"
    if re.match(r"https?://", value):
        return "other link"
    return "number" if re.fullmatch(r"\d+", value) else "text"


def show_txt(path):
    with zipfile.ZipFile(path) as z:
        found = [i for i in z.infolist() if i.filename.rsplit("/", 1)[-1] in TXT_FILES]
        if not found:
            sys.exit("No JSON or known TXT files in this ZIP. Is it a TikTok export?")
        for info in found:
            labels, unlabelled, lines = {}, 0, 0
            with z.open(info) as raw:
                for line in io.TextIOWrapper(raw, encoding="utf-8-sig", errors="replace"):
                    line = line.strip()
                    if not line:
                        continue
                    lines += 1
                    m = LABEL.fullmatch(line)
                    if m:
                        labels.setdefault(m[1], Counter())[shape(m[2])] += 1
                    else:
                        unlabelled += 1
            print(info.filename.rsplit("/", 1)[-1] + (": empty" if not lines else ""))
            hidden = 0
            for label, shapes in labels.items():
                n = sum(shapes.values())
                if n < max(2, lines * MIN_SHARE):
                    hidden += 1
                    continue
                print(f"  {label}: " + ", ".join(s for s, _ in shapes.most_common()))
            if hidden:
                print("  (rare labels hidden)")
            if unlabelled:
                print("  (some lines have no label)")


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    try:
        data = load(sys.argv[1])
    except (OSError, ValueError, zipfile.BadZipFile) as e:
        # Only the error type: messages can include file paths or content.
        sys.exit(f"Could not read this file as a TikTok JSON export ({type(e).__name__}).")
    if data is None:
        show_txt(sys.argv[1])
        return
    out = {}
    collect(data, (), out)
    for path, kinds in out.items():
        if path:
            print("  " * (len(path) - 1) + f"{path[-1]}: {', '.join(sorted(kinds))}")


if __name__ == "__main__":
    main()

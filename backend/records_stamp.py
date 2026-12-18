"""When the Board Records data last changed: the site header's "Updated On".

pipeline-refresh.yml rebuilds the gold CSV (meetings_ai_public.csv) every
week, but its contents only change when new minutes are parsed. A small
sidecar, records_updated_on.json, records the date the CSV's contents last
changed together with the CSV's SHA-256 at that point.

- scripts/stamp_records_updated.py runs after each rebuild and rewrites the
  sidecar only when the CSV's hash differs from the stamped one, so a quiet
  week leaves the file (and the refresh commit) alone.
- records_api.py serves the date as `updated_on`, but only while the stamped
  hash still matches the CSV the server loaded. A CSV changed some other way
  (a hand edit, an admin /load upload) gets no date rather than a wrong one.

File modification times are never used: Docker builds and git checkouts
reset them.

Stdlib only, so the refresh workflow can run it without the backend's
dependencies.
"""
from __future__ import annotations

import hashlib
import json
import os
from datetime import date
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parent
GOLD_CSV = BACKEND_DIR / "data" / "gold" / "meetings_ai_public.csv"
STAMP_FILE = BACKEND_DIR / "data" / "gold" / "records_updated_on.json"

PathLike = str | os.PathLike[str]


def file_sha256(path: PathLike) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def is_iso_date(value: object) -> bool:
    """True for a real calendar date written YYYY-MM-DD."""
    if not isinstance(value, str) or len(value) != 10:
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def read_stamp(stamp_path: PathLike = STAMP_FILE) -> dict[str, str] | None:
    """The sidecar's {"updated_on", "csv_sha256"}, or None if it is missing
    or malformed."""
    try:
        data: Any = json.loads(Path(stamp_path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    day, digest = data.get("updated_on"), data.get("csv_sha256")
    if not is_iso_date(day) or not isinstance(digest, str) or not digest:
        return None
    return {"updated_on": day, "csv_sha256": digest}


def read_updated_on(csv_path: PathLike | None, stamp_path: PathLike = STAMP_FILE) -> str | None:
    """YYYY-MM-DD the records CSV last changed, or None when that is unknown:
    no stamp, a malformed one, or one written for different CSV contents."""
    if not csv_path:
        return None
    stamp = read_stamp(stamp_path)
    if stamp is None:
        return None
    try:
        current = file_sha256(csv_path)
    except OSError:
        return None
    return stamp["updated_on"] if current == stamp["csv_sha256"] else None


def write_stamp(day: str, csv_sha256: str, stamp_path: PathLike = STAMP_FILE) -> None:
    if not is_iso_date(day):
        raise ValueError(f"not a YYYY-MM-DD date: {day!r}")
    body = json.dumps({"updated_on": day, "csv_sha256": csv_sha256}, indent=2) + "\n"
    Path(stamp_path).write_text(body, encoding="utf-8", newline="\n")


def refresh_stamp(csv_path: PathLike, day: str, stamp_path: PathLike = STAMP_FILE) -> bool:
    """Stamp `day` as the change date if the CSV's contents differ from the
    stamped ones. Returns True when the sidecar was written."""
    if not is_iso_date(day):
        raise ValueError(f"not a YYYY-MM-DD date: {day!r}")
    current = file_sha256(csv_path)
    stamp = read_stamp(stamp_path)
    if stamp is not None and stamp["csv_sha256"] == current:
        return False
    write_stamp(day, current, stamp_path)
    return True

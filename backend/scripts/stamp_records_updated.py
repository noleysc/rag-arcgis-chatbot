"""Record when the Board Records CSV last changed (records_stamp.py).

Run by pipeline-refresh.yml after each rebuild. The stamp is rewritten only
when the CSV's contents differ from the stamped ones, so a week with no new
minutes changes nothing and the refresh still commits nothing.

Usage:
    python backend/scripts/stamp_records_updated.py               # today, if the CSV changed
    python backend/scripts/stamp_records_updated.py --date 2026-12-12
    python backend/scripts/stamp_records_updated.py --from-git    # seed from the CSV's last commit

Dates are calendar days in Estero (America/New_York).
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from datetime import datetime, timedelta, timezone, tzinfo
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from records_stamp import GOLD_CSV, STAMP_FILE, file_sha256, refresh_stamp, write_stamp  # noqa: E402


def _estero_tz() -> tzinfo:
    try:
        from zoneinfo import ZoneInfo

        return ZoneInfo("America/New_York")
    except Exception:  # noqa: BLE001 - no tz database (e.g. Windows without tzdata)
        # Eastern Standard Time; off by an hour in summer, which only matters
        # for a change made between 11pm and midnight.
        return timezone(timedelta(hours=-5))


def _today() -> str:
    return datetime.now(_estero_tz()).date().isoformat()


def _git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=BACKEND_DIR.parent, check=True, capture_output=True, text=True
    ).stdout.strip()


def _last_commit_day(csv: Path) -> str:
    """Estero calendar day of the last commit that changed `csv`."""
    rel = csv.resolve().relative_to(BACKEND_DIR.parent.resolve()).as_posix()
    if _git("status", "--porcelain", "--", rel):
        sys.exit(f"{rel} has uncommitted changes; commit or discard them before seeding from git.")
    when = _git("log", "-1", "--format=%cI", "--", rel)
    if not when:
        sys.exit(f"No commit has changed {rel}.")
    return datetime.fromisoformat(when).astimezone(_estero_tz()).date().isoformat()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--csv", type=Path, default=GOLD_CSV, help="records CSV (default: the gold file)")
    parser.add_argument("--stamp", type=Path, default=STAMP_FILE, help="stamp file (default: %(default)s)")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--date", help="change date to record, YYYY-MM-DD (default: today in Estero)")
    group.add_argument(
        "--from-git",
        action="store_true",
        help="always rewrite, dated by the last commit that changed the CSV",
    )
    args = parser.parse_args()

    if not args.csv.is_file():
        sys.exit(f"No records CSV at {args.csv}")

    if args.from_git:
        day = _last_commit_day(args.csv)
        write_stamp(day, file_sha256(args.csv), args.stamp)
        print(f"Seeded {args.stamp.name}: records last changed {day} (from git).")
        return

    day = args.date or _today()
    if refresh_stamp(args.csv, day, args.stamp):
        print(f"Records CSV changed: {args.stamp.name} now says {day}.")
    else:
        print("Records CSV unchanged: stamp left as is.")


if __name__ == "__main__":
    main()

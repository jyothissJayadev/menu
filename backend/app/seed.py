"""Load the menu demo into an empty, explicitly selected test database."""

import argparse
import json
from datetime import timedelta

from bson import ObjectId

from .common import now
from .config import BACKEND
from .models.database import database, ensure_indexes, insert, new_client
from .models.menu import variants


def seed(db):
    if any(db[name].estimated_document_count() for name in db.list_collection_names()):
        raise SystemExit("The demo requires an empty database.")
    fixtures = json.loads((BACKEND / "fixtures" / "demo.json").read_text())
    ids = {row["_id"]: ObjectId() for rows in fixtures.values() for row in rows}
    ensure_indexes(db)
    timestamp = now()
    defaults = {
        "categories": {},
        "items": {"variants": []},
        "orders": {"date": "Today", "time": "ASAP"},
    }
    for name, rows in fixtures.items():
        for row in rows:
            for field in ("_id", "categoryId"):
                if field in row:
                    row[field] = ids[row[field]]
            for field in ("startTime", "endTime"):
                if field in row:
                    row[field] = timestamp - timedelta(minutes=row[field]["minutesBefore"])
            if name == "items" and "variants" in row:
                row["variants"] = variants(row["variants"])
            for line in row.get("items", []):
                line["itemId"] = ids[line["itemId"]]
                line.setdefault("variant", "")
            insert(db[name], {**defaults[name], **row})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, help="Empty demo database on the configured MongoDB server")
    args = parser.parse_args()
    with new_client() as client:
        if args.database == database(client).name:
            parser.error("Select a demo database distinct from the configured default.")
        seed(client[args.database])
    print(f"Lavino demo data loaded into {args.database}.")


if __name__ == "__main__":
    main()

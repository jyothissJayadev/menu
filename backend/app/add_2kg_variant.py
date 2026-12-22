"""Add a '2 kg' weight variant (priced at 2x the 1 kg price) to variant-based cakes."""

import argparse
import re

from bson import ObjectId

from . import config  # Load server environment before connecting to MongoDB.
from .common import now
from .models.database import database, new_client

TWO_KG_RE = re.compile(r"^2(?:\.0+)?\s*kg$", re.IGNORECASE)
ONE_KG_RE = re.compile(r"^1(?:\.0+)?\s*kg$", re.IGNORECASE)


def _format_price(value):
    rounded = round(float(value) * 2, 2)
    return int(rounded) if rounded.is_integer() else rounded


def add_2kg_variants(db, *, dry_run=False):
    updated = []
    already_present = []
    skipped_no_1kg = []
    skipped_single_price = 0

    for item in db.items.find({}):
        item_variants = item.get("variants") or []
        name = item.get("name") or str(item.get("_id"))
        if not item_variants:
            skipped_single_price += 1
            continue

        if any(TWO_KG_RE.match(str(v.get("weight") or "").strip()) for v in item_variants):
            already_present.append(name)
            continue

        one_kg = next(
            (v for v in item_variants if ONE_KG_RE.match(str(v.get("weight") or "").strip())),
            None,
        )
        one_kg_price = one_kg.get("price") if one_kg else None
        if one_kg_price is None or one_kg_price <= 0:
            skipped_no_1kg.append(name)
            continue

        new_variant = {
            "_id": ObjectId(),
            "weight": "2 kg",
            "price": _format_price(one_kg_price),
            "offerPrice": None,
        }
        if not dry_run:
            db.items.update_one(
                {"_id": item["_id"]},
                {"$push": {"variants": new_variant}, "$set": {"updatedAt": now()}},
            )
        updated.append((name, new_variant["price"]))

    return {
        "updated": updated,
        "already_present": already_present,
        "skipped_no_1kg": skipped_no_1kg,
        "skipped_single_price": skipped_single_price,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--database",
        help="Optional database name override (defaults to the configured database).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview changes without modifying the database.",
    )
    args = parser.parse_args()

    with new_client() as client:
        db = client[args.database] if args.database else database(client)
        result = add_2kg_variants(db, dry_run=args.dry_run)

    mode = "DRY RUN" if args.dry_run else "APPLIED"
    print(f"[{mode}] Target database: {args.database or 'configured default'}")
    print(f"Updated ({len(result['updated'])}):")
    for name, price in result["updated"]:
        print(f"  + {name}: 2 kg = ₹{price}")
    print(f"Already had 2 kg ({len(result['already_present'])})")
    print(f"Skipped single-price items ({result['skipped_single_price']})")
    if result["skipped_no_1kg"]:
        print(f"Skipped (no 1 kg price found — add manually) ({len(result['skipped_no_1kg'])}):")
        for name in result["skipped_no_1kg"]:
            print(f"  ! {name}")


if __name__ == "__main__":
    main()

"""Create or rotate Lavino's shared staff account in the configured database."""

import argparse
import os
from getpass import getpass

import bcrypt

from . import config  # Load server environment before parsing account settings.
from .models.database import database, new_client, verify_single_shop
from .models.staff import provision


def account(phone):
    password = os.getenv("LAVINO_STAFF_PASSWORD")
    if password is None:
        password = getpass("Staff password: ")
        if password != getpass("Confirm staff password: "):
            raise ValueError("Passwords do not match.")
    raw = password.encode()
    if len(password) < 4 or len(raw) > 72:
        raise ValueError("Password must have at least 4 characters and at most 72 UTF-8 bytes.")
    return {
        "phone": phone,
        "name": os.getenv("LAVINO_STAFF_NAME") or "Lavino Staff",
        "password": bcrypt.hashpw(raw, bcrypt.gensalt()).decode(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phone", default=os.getenv("LAVINO_STAFF_PHONE"))
    args = parser.parse_args()
    phone = (args.phone or "").strip()
    if not phone:
        parser.error("Provide the shared account phone number with --phone.")
    try:
        shared = account(phone)
    except ValueError as error:
        parser.error(str(error))
    with new_client() as client:
        db = database(client)
        verify_single_shop(db)
        provision(db, shared)
    print("Lavino shared staff account provisioned.")


if __name__ == "__main__":
    main()

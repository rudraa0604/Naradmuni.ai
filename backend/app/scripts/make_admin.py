"""One-time CLI script to promote an existing user to admin.

Usage:
    cd backend
    python -m app.scripts.make_admin owner@example.com
"""

from __future__ import annotations

import sys

from app.db import SessionLocal, init_db
from app.models.user import User
from app.terminal.core.audit import record_audit_log


def promote_user_to_admin(email: str) -> int:
    normalized = email.strip().lower()
    if not normalized or "@" not in normalized:
        print("Error: please provide a valid email address.")
        return 1

    init_db()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == normalized).first()
        if user is None:
            print(f"Error: user '{normalized}' not found. Register the account first.")
            return 1
        old_role = getattr(user, "role", "public")
        if old_role == "admin":
            print(f"OK: '{normalized}' is already an admin.")
            return 0
        user.role = "admin"
        record_audit_log(
            db,
            actor=None,
            action="user.role_promoted_cli",
            target_type="user",
            target_id=str(user.id),
            old_value={"role": old_role},
            new_value={"role": "admin"},
            note="One-time local make_admin script",
        )
        db.commit()
        print(f"OK: promoted '{normalized}' from '{old_role}' to 'admin'.")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python -m app.scripts.make_admin <email>")
        raise SystemExit(1)
    raise SystemExit(promote_user_to_admin(sys.argv[1]))

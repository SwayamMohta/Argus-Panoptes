"""Seed the superintendent administrator account in Supabase Auth & Profiles.

Run from backend/:
    python -m scripts.seed_admin

Idempotent: registers or locates the admin user in Supabase Auth, confirms the
account, and assigns the 'admin' role in public.profiles.
"""

import json
import os
import sys
import urllib.error
import urllib.request
from decimal import Decimal
from pathlib import Path
from uuid import UUID

from sqlalchemy import text


def _load_env() -> None:
    env_path = Path(__file__).resolve().parents[1] / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key not in os.environ:
            os.environ[key] = value


_load_env()

ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@argus.gov.in")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "ArgusAdmin#2026")
ADMIN_HANDLE = os.environ.get("ADMIN_HANDLE", "admin_hq")
ADMIN_NAME = os.environ.get("ADMIN_NAME", "Superintendent Administrator")

SUPABASE_URL = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY") or ""


def _signup_or_find_auth_user() -> UUID | None:
    """Register the admin account via Supabase Auth API if not yet present."""
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        return None

    signup_url = f"{SUPABASE_URL}/auth/v1/signup"
    payload = json.dumps({"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}).encode("utf-8")
    req = urllib.request.Request(
        signup_url,
        data=payload,
        headers={
            "apikey": SUPABASE_ANON_KEY,
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            user_id = data.get("user", {}).get("id") or data.get("id")
            if user_id:
                print(f"Created Supabase Auth user: {ADMIN_EMAIL} ({user_id})")
                return UUID(user_id)
    except urllib.error.HTTPError as exc:
        err_msg = exc.read().decode("utf-8")
        if exc.code == 422 or "already registered" in err_msg.lower():
            print(f"Auth user {ADMIN_EMAIL} already registered in Supabase Auth.")
        else:
            print(f"Note: Supabase Auth signup returned {exc.code}: {err_msg}", file=sys.stderr)

    return None


def seed_admin() -> None:
    from app.db.session import SessionLocal
    from app.models.user import Profile, UserPreferences

    auth_id = _signup_or_find_auth_user()

    with SessionLocal() as db:
        if auth_id is None:
            row = db.execute(
                text("SELECT id FROM auth.users WHERE email = :email"),
                {"email": ADMIN_EMAIL},
            ).fetchone()
            if row:
                auth_id = UUID(str(row[0]))

        if auth_id is None:
            auth_id = UUID(os.environ.get("ADMIN_USER_ID", "33333333-3333-4333-8333-333333333333"))
            print(f"Using fallback admin ID: {auth_id}")
        else:
            db.execute(
                text(
                    "UPDATE auth.users "
                    "SET email_confirmed_at = COALESCE(email_confirmed_at, NOW()) "
                    "WHERE id = :id"
                ),
                {"id": auth_id},
            )

        # Upsert Profile
        profile = db.get(Profile, auth_id)
        if profile is None:
            profile = Profile(
                id=auth_id,
                handle=ADMIN_HANDLE,
                display_name=ADMIN_NAME,
                email=ADMIN_EMAIL,
                role="admin",
                area="GHMC Headquarters",
                city="Hyderabad",
                state="Telangana",
                avatar_type="preset",
                avatar_icon="shield",
                avatar_icon_color="#1E2328",
                avatar_bg="#F8FAFC",
                banner_theme="civicGreen",
                score_percentage=Decimal("100.00"),
                digilocker_verified=True,
            )
            db.add(profile)
        else:
            profile.role = "admin"
            profile.handle = ADMIN_HANDLE
            profile.display_name = ADMIN_NAME
            profile.email = ADMIN_EMAIL
            profile.deleted_at = None

        # Upsert UserPreferences
        prefs = db.get(UserPreferences, auth_id)
        if prefs is None:
            db.add(UserPreferences(user_id=auth_id))

        # Also support admin@mail.com if it exists in auth.users
        admin_mail_row = db.execute(
            text("SELECT id FROM auth.users WHERE email = 'admin@mail.com'")
        ).fetchone()
        if admin_mail_row:
            mail_id = UUID(str(admin_mail_row[0]))
            mail_profile = db.get(Profile, mail_id)
            if mail_profile is None:
                mail_profile = Profile(
                    id=mail_id,
                    handle="admin_mail",
                    display_name="Admin (admin@mail.com)",
                    email="admin@mail.com",
                    role="admin",
                    area="GHMC Headquarters",
                    city="Hyderabad",
                    state="Telangana",
                    avatar_type="preset",
                    avatar_icon="shield",
                    avatar_icon_color="#1E2328",
                    avatar_bg="#F8FAFC",
                    banner_theme="civicGreen",
                    score_percentage=Decimal("100.00"),
                    digilocker_verified=True,
                )
                db.add(mail_profile)
            else:
                mail_profile.role = "admin"
                mail_profile.deleted_at = None

            if db.get(UserPreferences, mail_id) is None:
                db.add(UserPreferences(user_id=mail_id))
            print(f"Also granted 'admin' role to existing admin@mail.com ({mail_id})")

        db.commit()

        print("\n=======================================================")
        print("  ADMIN ACCOUNT SEEDED SUCCESSFULLY IN SUPABASE")
        print("=======================================================")
        print(f"  Email:    {ADMIN_EMAIL}")
        print(f"  Password: {ADMIN_PASSWORD}")
        print(f"  UUID:     {auth_id}")
        print("  Role:     admin")
        print("=======================================================\n")


if __name__ == "__main__":
    seed_admin()

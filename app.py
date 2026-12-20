"""Secret Santa – groups edition.

Anyone can register, create a group and share its invite code.
Each group has its own members, wishlists, budget and draw.
The person who creates a group is its organizer.
"""
import os
import random
import re
import secrets
import sqlite3
import tempfile
from datetime import datetime
from functools import wraps

from flask import Flask, g, jsonify, redirect, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash

BASE = os.path.dirname(os.path.abspath(__file__))
# Where the SQLite file lives. Set DATABASE_PATH to point at a persistent disk/volume.
# If the app folder is read-only (e.g. serverless hosts), fall back to a temp folder.
DB_PATH = os.environ.get("DATABASE_PATH") or os.path.join(
    BASE if os.access(BASE, os.W_OK) else tempfile.gettempdir(), "secretsanta.db"
)
# Hosted Postgres (e.g. Neon on Vercel). When unset the app uses the local SQLite file above.
DATABASE_URL = (os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL") or "").strip()
DATABASE_URL = re.sub(r"([?&])supa=[^&]*&?", r"\1", DATABASE_URL).rstrip("?&")  # libpq rejects this extra param
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I
MIN_MEMBERS = 3
# The site admin (same account as the original app). Override with environment variables.
ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "jahnavi").strip().lower()
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "jahnavi789@")

app = Flask(__name__, static_folder="public", static_url_path="")


def _secret_key():
    key = os.environ.get("SECRET_KEY")
    if key:
        return key
    path = os.path.join(BASE, ".secret_key")
    try:
        if not os.path.exists(path):
            with open(path, "w") as fh:
                fh.write(secrets.token_hex(32))
        with open(path) as fh:
            return fh.read().strip()
    except OSError:
        print("WARNING: set the SECRET_KEY environment variable; using a temporary key "
              "(everyone will be logged out whenever the server restarts).")
        return secrets.token_hex(32)


app.secret_key = _secret_key()
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=bool(os.environ.get("VERCEL")),  # HTTPS only when deployed on Vercel
)

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  login_count INTEGER NOT NULL DEFAULT 0,
  last_login_at TEXT,
  phone TEXT,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gift_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  budget TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  include_owner INTEGER NOT NULL DEFAULT 1,
  is_drawn INTEGER NOT NULL DEFAULT 0,
  drawn_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  group_id INTEGER NOT NULL REFERENCES gift_groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wishlist TEXT NOT NULL DEFAULT '',
  assigned_to_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (group_id, user_id)
);
"""


def now():
    return datetime.now().strftime("%d %b %Y, %I:%M %p")


class DB:
    """Thin wrapper so the same SQL runs on SQLite (local) and Postgres (hosted)."""

    def __init__(self):
        self.pg = bool(DATABASE_URL)
        if self.pg:
            import psycopg
            from psycopg.rows import dict_row

            # prepare_threshold=None keeps it compatible with pooled (pgbouncer) connections
            self.conn = psycopg.connect(
                DATABASE_URL, row_factory=dict_row, prepare_threshold=None, connect_timeout=10
            )
        else:
            self.conn = sqlite3.connect(DB_PATH)
            self.conn.row_factory = sqlite3.Row
            self.conn.execute("PRAGMA foreign_keys = ON")

    def execute(self, sql, params=()):
        if self.pg:
            sql = sql.replace("?", "%s")
        return self.conn.execute(sql, params)

    def insert(self, sql, params=()):
        """Run an INSERT and return the new row's id."""
        if self.pg:
            return self.execute(sql + " RETURNING id", params).fetchone()["id"]
        return self.execute(sql, params).lastrowid

    def commit(self):
        self.conn.commit()

    def close(self):
        self.conn.close()


def get_db():
    if "db" not in g:
        g.db = DB()
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = DB()
    try:
        if db.pg:
            db.execute("SELECT pg_advisory_xact_lock(727274)")  # serialise simultaneous cold starts
        schema = SCHEMA.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "SERIAL PRIMARY KEY") if db.pg else SCHEMA
        for statement in schema.split(";"):
            if statement.strip():
                db.execute(statement)
        if not db.pg:  # upgrade SQLite files made by earlier versions
            for table, column, ddl in (
                ("users", "login_count", "INTEGER NOT NULL DEFAULT 0"),
                ("users", "last_login_at", "TEXT"),
                ("users", "is_admin", "INTEGER NOT NULL DEFAULT 0"),
                ("users", "phone", "TEXT"),
                ("gift_groups", "include_owner", "INTEGER NOT NULL DEFAULT 1"),
            ):
                if column not in [r[1] for r in db.execute(f"PRAGMA table_info({table})")]:
                    db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL")
        db.execute("UPDATE users SET login_count = 1 WHERE login_count = 0 AND is_admin = 0")
        row = db.execute(
            "SELECT id, is_admin, password_hash FROM users WHERE username = ?", (ADMIN_USERNAME,)
        ).fetchone()
        if row is None:
            db.execute(
                "INSERT INTO users (username, display_name, password_hash, login_count, is_admin, created_at) VALUES (?,?,?,?,1,?)",
                (ADMIN_USERNAME, ADMIN_USERNAME.capitalize(), generate_password_hash(ADMIN_PASSWORD), 0, now()),
            )
        elif not row["is_admin"] or (
            os.environ.get("ADMIN_PASSWORD") and not check_password_hash(row["password_hash"], ADMIN_PASSWORD)
        ):
            # first time this account becomes admin, or a new admin password was supplied
            db.execute(
                "UPDATE users SET is_admin = 1, password_hash = ? WHERE id = ?",
                (generate_password_hash(ADMIN_PASSWORD), row["id"]),
            )
        db.commit()
    finally:
        db.close()


def normalize_phone(raw):
    """Return (normalized, error). Empty input is allowed and returns (None, None).
    10-digit numbers are treated as Indian mobiles (+91); other countries need a leading +."""
    raw = str(raw or "").strip()
    if not raw:
        return None, None
    plus = raw.startswith("+")
    digits = re.sub(r"\D", "", raw)
    if not plus:
        if len(digits) == 12 and digits.startswith("91"):
            digits, plus = digits[2:], False
        if len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        if len(digits) == 10 and digits[0] in "6789":
            return "+91" + digits, None
        return None, "Enter a 10-digit mobile number, or include the country code like +44 7700 900123."
    if not 8 <= len(digits) <= 15:
        return None, "That phone number doesn't look right."
    return "+" + digits, None


def err(message, status=400):
    return jsonify({"error": message}), status


def body():
    return request.get_json(silent=True) or {}


def text(data, key, limit):
    return str(data.get(key) or "").strip()[:limit]


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        uid = session.get("uid")
        user = (
            get_db().execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
            if uid
            else None
        )
        if not user:
            session.clear()
            return err("Please log in.", 401)
        g.user = user
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn):
    @wraps(fn)
    @login_required
    def wrapper(*args, **kwargs):
        if not g.user["is_admin"]:
            return err("Admins only.", 403)
        return fn(*args, **kwargs)

    return wrapper


def load_group(gid, owner_only=False):
    """Return (group, membership, error). Non-members get a 404."""
    db = get_db()
    group = db.execute("SELECT * FROM gift_groups WHERE id = ?", (gid,)).fetchone()
    member = group and db.execute(
        "SELECT * FROM memberships WHERE group_id = ? AND user_id = ?",
        (gid, g.user["id"]),
    ).fetchone()
    if not member:
        return None, None, err("Group not found.", 404)
    if owner_only and group["owner_id"] != g.user["id"]:
        return None, None, err("Only the organizer can do this.", 403)
    return group, member, None


def reset_draw(gid):
    db = get_db()
    db.execute("UPDATE memberships SET assigned_to_id = NULL WHERE group_id = ?", (gid,))
    db.execute("UPDATE gift_groups SET is_drawn = 0, drawn_at = NULL WHERE id = ?", (gid,))


def group_detail(group):
    db = get_db()
    me = g.user["id"]
    rows = db.execute(
        """SELECT u.id, u.display_name, u.username, u.login_count, u.last_login_at,
                  m.wishlist, m.assigned_to_id, m.joined_at
           FROM memberships m JOIN users u ON u.id = m.user_id
           WHERE m.group_id = ? ORDER BY m.joined_at, u.id""",
        (group["id"],),
    ).fetchall()
    by_id = {r["id"]: r for r in rows}
    mine = by_id[me]
    is_owner = group["owner_id"] == me
    target = by_id.get(mine["assigned_to_id"]) if group["is_drawn"] else None
    data = {
        "id": group["id"],
        "name": group["name"],
        "code": group["code"],
        "budget": group["budget"],
        "note": group["note"],
        "include_owner": bool(group["include_owner"]),
        "is_drawn": bool(group["is_drawn"]),
        "drawn_at": group["drawn_at"],
        "is_owner": is_owner,
        "min_members": MIN_MEMBERS,
        "my_wishlist": mine["wishlist"],
        "match": {"name": target["display_name"], "username": target["username"],
                  "wishlist": target["wishlist"]} if target else None,
        "members": [
            {"id": r["id"], "name": r["display_name"], "username": r["username"],
             "wishlist": r["wishlist"], "is_owner": r["id"] == group["owner_id"],
             "is_me": r["id"] == me}
            for r in rows
        ],
    }
    return data


# ---------------------------------------------------------------- pages / auth
def _asset_version():
    """Changes whenever the CSS/JS change, so browsers never reuse stale files."""
    ident = os.environ.get("VERCEL_DEPLOYMENT_ID") or os.environ.get("VERCEL_GIT_COMMIT_SHA")
    if ident:
        return re.sub(r"[^A-Za-z0-9]", "", ident)[:16]
    folder = os.path.join(BASE, "public")
    try:
        return str(int(max(os.path.getmtime(os.path.join(folder, f)) for f in os.listdir(folder))))
    except (OSError, ValueError):
        return "1"


@app.get("/favicon.ico")
def favicon():
    return redirect("/favicon.svg", code=307)


@app.get("/")
def index():
    resp = app.make_response(render_template("index.html", v=_asset_version()))
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/me")
def me():
    uid = session.get("uid")
    user = (
        get_db().execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        if uid
        else None
    )
    if not user:
        return jsonify({"user": None})
    groups = get_db().execute(
        """SELECT gg.id, gg.name, gg.code, gg.is_drawn, gg.owner_id,
                  (SELECT COUNT(*) FROM memberships x WHERE x.group_id = gg.id) AS members
           FROM gift_groups gg JOIN memberships m ON m.group_id = gg.id
           WHERE m.user_id = ? ORDER BY gg.created_at DESC, gg.id DESC""",
        (user["id"],),
    ).fetchall()
    return jsonify(
        {
            "user": {"id": user["id"], "name": user["display_name"], "username": user["username"],
                     "is_admin": bool(user["is_admin"]), "phone": user["phone"] or ""},
            "groups": [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "code": r["code"],
                    "members": r["members"],
                    "is_drawn": bool(r["is_drawn"]),
                    "is_owner": r["owner_id"] == user["id"],
                }
                for r in groups
            ],
        }
    )


@app.post("/api/register")
def register():
    data = body()
    name = text(data, "display_name", 40)
    username = text(data, "username", 20).lower()
    password = str(data.get("password") or "")
    if not name:
        return err("Please enter your name.")
    if username == ADMIN_USERNAME:
        return err("That username is reserved.", 409)
    if not re.fullmatch(r"[a-z0-9_]{3,20}", username):
        return err("Username must be 3–20 characters: letters, numbers or underscore.")
    if len(password) < 6:
        return err("Password must be at least 6 characters.")
    phone, phone_err = normalize_phone(data.get("phone"))
    if phone_err:
        return err(phone_err)
    db = get_db()
    if db.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
        return err("That username is taken.", 409)
    if phone and db.execute("SELECT 1 FROM users WHERE phone = ?", (phone,)).fetchone():
        return err("That phone number is already registered.", 409)
    uid = db.insert(
        "INSERT INTO users (username, display_name, password_hash, phone, login_count, last_login_at, created_at) VALUES (?,?,?,?,?,?,?)",
        (username, name, generate_password_hash(password), phone, 1, now(), now()),
    )
    db.commit()
    session.clear()
    session["uid"] = uid
    return jsonify({"ok": True})


@app.post("/api/login")
def login():
    data = body()
    ident = text(data, "username", 40).lower()
    db = get_db()
    user = db.execute("SELECT * FROM users WHERE username = ?", (ident,)).fetchone()
    if not user and re.fullmatch(r"[+\d][\d\s\-]{6,}", ident):
        phone, _e = normalize_phone(ident)
        user = phone and db.execute("SELECT * FROM users WHERE phone = ?", (phone,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], str(data.get("password") or "")):
        return err("Incorrect username or password.", 401)
    get_db().execute(
        "UPDATE users SET login_count = login_count + 1, last_login_at = ? WHERE id = ?",
        (now(), user["id"]),
    )
    get_db().commit()
    session.clear()
    session["uid"] = user["id"]
    return jsonify({"ok": True})


@app.post("/api/account")
@login_required
def update_account():
    phone, phone_err = normalize_phone(body().get("phone"))
    if phone_err:
        return err(phone_err)
    db = get_db()
    if phone and db.execute(
        "SELECT 1 FROM users WHERE phone = ? AND id <> ?", (phone, g.user["id"])
    ).fetchone():
        return err("That phone number is already registered.", 409)
    db.execute("UPDATE users SET phone = ? WHERE id = ?", (phone, g.user["id"]))
    db.commit()
    return jsonify({"ok": True, "phone": phone or ""})


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------- groups
def new_code(db):
    while True:
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
        if not db.execute("SELECT 1 FROM gift_groups WHERE code = ?", (code,)).fetchone():
            return code


@app.post("/api/groups")
@login_required
def create_group():
    data = body()
    name = text(data, "name", 50)
    if not name:
        return err("Please give your group a name.")
    db = get_db()
    gid = db.insert(
        "INSERT INTO gift_groups (name, code, owner_id, budget, note, created_at) VALUES (?,?,?,?,?,?)",
        (name, new_code(db), g.user["id"], text(data, "budget", 40), "", now()),
    )
    db.execute(
        "INSERT INTO memberships (group_id, user_id, joined_at) VALUES (?,?,?)",
        (gid, g.user["id"], now()),
    )
    db.commit()
    return jsonify({"id": gid})


@app.post("/api/groups/join")
@login_required
def join_group():
    code = re.sub(r"[^A-Za-z0-9]", "", str(body().get("code") or "")).upper()
    db = get_db()
    group = db.execute("SELECT * FROM gift_groups WHERE code = ?", (code,)).fetchone()
    if not group:
        return err("No group found with that code.", 404)
    if db.execute(
        "SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ?",
        (group["id"], g.user["id"]),
    ).fetchone():
        return jsonify({"id": group["id"]})
    if group["is_drawn"]:
        return err("This group's draw has already happened. Ask the organizer to reset it first.", 409)
    db.execute(
        "INSERT INTO memberships (group_id, user_id, joined_at) VALUES (?,?,?)",
        (group["id"], g.user["id"], now()),
    )
    db.commit()
    return jsonify({"id": group["id"]})


@app.get("/api/groups/<int:gid>")
@login_required
def get_group(gid):
    group, _m, e = load_group(gid)
    return e or jsonify(group_detail(group))


@app.post("/api/groups/<int:gid>/wishlist")
@login_required
def set_wishlist(gid):
    _g, _m, e = load_group(gid)
    if e:
        return e
    get_db().execute(
        "UPDATE memberships SET wishlist = ? WHERE group_id = ? AND user_id = ?",
        (text(body(), "wishlist", 300), gid, g.user["id"]),
    )
    get_db().commit()
    return jsonify({"ok": True})


@app.post("/api/groups/<int:gid>/settings")
@login_required
def settings(gid):
    _g, _m, e = load_group(gid, owner_only=True)
    if e:
        return e
    data = body()
    name = text(data, "name", 50)
    if not name:
        return err("Group name can't be empty.")
    get_db().execute(
        "UPDATE gift_groups SET name = ?, budget = ?, note = ? WHERE id = ?",
        (name, text(data, "budget", 40), text(data, "note", 200), gid),
    )
    get_db().commit()
    return jsonify({"ok": True})


@app.post("/api/groups/<int:gid>/include-owner")
@login_required
def include_owner(gid):
    _g, _m, e = load_group(gid, owner_only=True)
    if e:
        return e
    get_db().execute(
        "UPDATE gift_groups SET include_owner = ? WHERE id = ?",
        (1 if body().get("include") else 0, gid),
    )
    get_db().commit()
    return jsonify({"ok": True})


def run_draw(group):
    """Shuffle the group into one circle. Returns an error message or None."""
    db = get_db()
    gid = group["id"]
    ids = [r["user_id"] for r in db.execute("SELECT user_id FROM memberships WHERE group_id = ?", (gid,))]
    if not group["include_owner"]:
        ids = [i for i in ids if i != group["owner_id"]]
    if len(ids) < MIN_MEMBERS:
        return f"You need at least {MIN_MEMBERS} people taking part to draw names."
    reset_draw(gid)
    random.SystemRandom().shuffle(ids)  # one big circle: nobody can draw themselves
    for i, uid in enumerate(ids):
        db.execute(
            "UPDATE memberships SET assigned_to_id = ? WHERE group_id = ? AND user_id = ?",
            (ids[(i + 1) % len(ids)], gid, uid),
        )
    db.execute("UPDATE gift_groups SET is_drawn = 1, drawn_at = ? WHERE id = ?", (now(), gid))
    db.commit()
    return None


@app.post("/api/groups/<int:gid>/draw")
@login_required
def draw(gid):
    group, _m, e = load_group(gid, owner_only=True)
    if e:
        return e
    msg = run_draw(group)
    return err(msg) if msg else jsonify({"ok": True})


@app.post("/api/groups/<int:gid>/reset")
@login_required
def reset(gid):
    _g, _m, e = load_group(gid, owner_only=True)
    if e:
        return e
    reset_draw(gid)
    get_db().commit()
    return jsonify({"ok": True})


@app.post("/api/groups/<int:gid>/leave")
@login_required
def leave(gid):
    group, _m, e = load_group(gid)
    if e:
        return e
    if group["owner_id"] == g.user["id"]:
        return err("The organizer can't leave. Delete the group instead.", 409)
    get_db().execute("DELETE FROM memberships WHERE group_id = ? AND user_id = ?", (gid, g.user["id"]))
    reset_draw(gid)  # a missing member would break the circle
    get_db().commit()
    return jsonify({"ok": True})


@app.delete("/api/groups/<int:gid>/members/<int:uid>")
@login_required
def remove_member(gid, uid):
    group, _m, e = load_group(gid, owner_only=True)
    if e:
        return e
    if uid == group["owner_id"]:
        return err("You can't remove the organizer.", 409)
    get_db().execute("DELETE FROM memberships WHERE group_id = ? AND user_id = ?", (gid, uid))
    reset_draw(gid)
    get_db().commit()
    return jsonify({"ok": True})


@app.delete("/api/groups/<int:gid>")
@login_required
def delete_group(gid):
    _g, _m, e = load_group(gid, owner_only=True)
    if e:
        return e
    get_db().execute("DELETE FROM gift_groups WHERE id = ?", (gid,))
    get_db().commit()
    return jsonify({"ok": True})



# ----------------------------------------------------------------------- admin
@app.get("/api/admin/overview")
@admin_required
def admin_overview():
    db = get_db()
    users = db.execute(
        """SELECT u.id, u.display_name, u.username, u.phone, u.login_count, u.last_login_at, u.created_at, u.is_admin,
                  (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id) AS groups
           FROM users u ORDER BY u.id"""
    ).fetchall()
    groups = []
    for gr in db.execute(
        """SELECT gg.*, u.display_name AS owner_name FROM gift_groups gg
           JOIN users u ON u.id = gg.owner_id ORDER BY gg.id DESC"""
    ).fetchall():
        rows = db.execute(
            """SELECT u.id, u.display_name, u.username, m.wishlist, m.assigned_to_id
               FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?
               ORDER BY m.joined_at, u.id""",
            (gr["id"],),
        ).fetchall()
        by_id = {r["id"]: r for r in rows}
        groups.append(
            {
                "id": gr["id"], "name": gr["name"], "code": gr["code"], "owner": gr["owner_name"],
                "budget": gr["budget"], "members": len(rows), "is_drawn": bool(gr["is_drawn"]),
                "drawn_at": gr["drawn_at"],
                "pairings": [
                    {
                        "giver": {"name": r["display_name"], "username": r["username"]},
                        "receiver": {
                            "name": by_id[r["assigned_to_id"]]["display_name"],
                            "username": by_id[r["assigned_to_id"]]["username"],
                            "wishlist": by_id[r["assigned_to_id"]]["wishlist"],
                        },
                    }
                    for r in rows if gr["is_drawn"] and r["assigned_to_id"] in by_id
                ],
            }
        )
    return jsonify(
        {
            "stats": {
                "users": sum(1 for u in users if not u["is_admin"]),
                "logged_in": sum(1 for u in users if not u["is_admin"] and u["login_count"] > 0),
                "groups": len(groups),
                "drawn": sum(1 for x in groups if x["is_drawn"]),
            },
            "groups": groups,
            "users": [
                {"id": u["id"], "name": u["display_name"], "username": u["username"],
                 "phone": u["phone"] or "", "logged_in": u["login_count"] > 0, "logins": u["login_count"],
                 "last_login": u["last_login_at"], "joined": u["created_at"],
                 "groups": u["groups"], "is_admin": bool(u["is_admin"])}
                for u in users
            ],
        }
    )


def _admin_group(gid):
    group = get_db().execute("SELECT * FROM gift_groups WHERE id = ?", (gid,)).fetchone()
    return group, (None if group else err("Group not found.", 404))


@app.post("/api/admin/groups/<int:gid>/draw")
@admin_required
def admin_draw(gid):
    group, e = _admin_group(gid)
    if e:
        return e
    msg = run_draw(group)
    return err(msg) if msg else jsonify({"ok": True})


@app.post("/api/admin/groups/<int:gid>/reset")
@admin_required
def admin_reset(gid):
    _group, e = _admin_group(gid)
    if e:
        return e
    reset_draw(gid)
    get_db().commit()
    return jsonify({"ok": True})


@app.delete("/api/admin/groups/<int:gid>")
@admin_required
def admin_delete_group(gid):
    _group, e = _admin_group(gid)
    if e:
        return e
    get_db().execute("DELETE FROM gift_groups WHERE id = ?", (gid,))
    get_db().commit()
    return jsonify({"ok": True})


@app.delete("/api/admin/users/<int:uid>")
@admin_required
def admin_remove_user(uid):
    db = get_db()
    user = db.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    if not user:
        return err("User not found.", 404)
    if user["is_admin"]:
        return err("The admin account can't be removed.", 409)
    joined = [r["group_id"] for r in db.execute("SELECT group_id FROM memberships WHERE user_id = ?", (uid,))]
    db.execute("DELETE FROM users WHERE id = ?", (uid,))  # also deletes groups they organized
    for gid in joined:
        reset_draw(gid)  # a missing member would break the circle
    db.commit()
    return jsonify({"ok": True})


init_db()

if __name__ == "__main__":
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", 5000)),
            debug=os.environ.get("FLASK_DEBUG") == "1")

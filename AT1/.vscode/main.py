import os
import secrets
import sqlite3
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, current_app, flash, g, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash


HTML_DIR = Path(__file__).resolve().parent.parent / "html"
DATABASE = Path(__file__).resolve().with_name("users.sqlite3")


def get_db():
    if 'db' not in g:
        g.db = sqlite3.connect(
            current_app.config['DATABASE'],
            detect_types=sqlite3.PARSE_DECLTYPES
        )
        g.db.row_factory = sqlite3.Row

    return g.db


def close_db(_error=None):
    db = g.pop('db', None)

    if db is not None:
        db.close()

app = Flask(
    __name__,
    template_folder=str(HTML_DIR),
    static_folder=str(HTML_DIR),
    static_url_path="",
)
app.config.update(
    DATABASE=str(DATABASE),
    SECRET_KEY=os.environ.get("FLASK_SECRET_KEY") or secrets.token_hex(32),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
)
app.teardown_appcontext(close_db)


def init_db():
    get_db().execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL COLLATE NOCASE UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    get_db().commit()


def password_meets_requirements(password):
    return (
        8 <= len(password) <= 128
        and any(character.isupper() for character in password)
        and any(character.islower() for character in password)
        and any(character.isdigit() for character in password)
        and any(
            not character.isalnum() and not character.isspace()
            for character in password
        )
    )


def safe_next_url(target):
    if not target or "\\" in target:
        return None

    parsed = urlsplit(target)
    if (
        parsed.scheme
        or parsed.netloc
        or not parsed.path.startswith("/")
        or parsed.path.startswith("//")
    ):
        return None

    return target


with app.app_context():
    init_db()


@app.route("/")
def home():
    return render_template("home.html", username=session.get("username"))


@app.route("/home")
@app.route("/home.html")
def home_page_alias():
    return redirect(url_for("home"))


@app.route("/minigames")
def minigames():
    return render_template("minigames.html", username=session.get("username"))


@app.route("/minigames.html")
def minigames_page_alias():
    return redirect(url_for("minigames"))


@app.route("/login", methods=["GET", "POST"])
def login():
    next_url = safe_next_url(request.values.get("next"))

    if request.method == "GET" and session.get("username") and next_url:
        return redirect(next_url)

    if request.method == "POST":
        action = request.form.get("action")
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")

        if action == "register":
            if not 3 <= len(username) <= 32 or not username.isascii() or not all(
                character.isalnum() or character == "_" for character in username
            ):
                flash("Use a username of 3-32 letters, numbers, or underscores.", "error")
            elif not password_meets_requirements(password):
                flash(
                    "Your password must be 8-128 characters and include an uppercase "
                    "letter, a lowercase letter, a number, and a symbol.",
                    "error",
                )
            else:
                try:
                    with get_db():
                        get_db().execute(
                            "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                            (username, generate_password_hash(password)),
                        )
                except sqlite3.IntegrityError:
                    flash("That username is already taken.", "error")
                else:
                    session.clear()
                    session["username"] = username
                    flash("Your account has been created.", "success")
                    return redirect(next_url or url_for("home"))
        elif action == "login":
            user = get_db().execute(
                "SELECT username, password_hash FROM users WHERE username = ?",
                (username,),
            ).fetchone()
            if user is None or not check_password_hash(user["password_hash"], password):
                flash("Username or password is incorrect.", "error")
            else:
                session.clear()
                session["username"] = user["username"]
                flash("You are now logged in.", "success")
                return redirect(next_url or url_for("home"))
        else:
            flash("Choose an account action and try again.", "error")

    return render_template(
        "login.html",
        username=session.get("username"),
        next_url=next_url,
    )


@app.route("/login.html")
def login_page_alias():
    return redirect(url_for("login"))


@app.route("/logout", methods=["POST"])
def logout():
    session.clear()
    flash("You have been logged out.", "success")
    return redirect(url_for("login"))


def render_part(part_number):
    if not 1 <= part_number <= 9:
        return redirect(url_for("home"))

    return render_template(
        f"part_{part_number}.html",
        username=session.get("username"),
    )


@app.route("/part_<int:part_number>")
@app.route("/part_<int:part_number>.html")
def story_part(part_number):
    return render_part(part_number)


for part_number in range(1, 10):
    app.add_url_rule(
        f"/part_{part_number}",
        endpoint=f"story_part_{part_number}",
        view_func=lambda number=part_number: render_part(number),
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)

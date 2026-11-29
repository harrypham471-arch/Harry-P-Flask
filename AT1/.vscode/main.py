import sqlite3
from datetime import datetime

import click
from pathlib import Path

from flask import Flask, render_template, current_app, g


HTML_DIR = Path(__file__).resolve().parent.parent / "html"


def get_db():
    if 'db' not in g:
        g.db = sqlite3.connect(
            current_app.config['DATABASE'],
            detect_types=sqlite3.PARSE_DECLTYPES
        )
        g.db.row_factory = sqlite3.Row

    return g.db


def close_db(e=None):
    db = g.pop('db', None)

    if db is not None:
        db.close()

app = Flask(
    __name__,
    template_folder=str(HTML_DIR),
    static_folder=str(HTML_DIR),
    static_url_path="",
)


@app.route("/")
def home():
    return render_template("home.html")


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)

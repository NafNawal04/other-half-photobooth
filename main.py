"""Other Half Photobooth - FastAPI backend.

Serves the website in ./docs and stores each booth session (two halves of a
photo strip) as a small JSON file in ./data.

Run locally:
    pip install -r requirements.txt
    uvicorn main:app --reload
then open http://127.0.0.1:8000
"""

import json
import re
import secrets
import threading
import time
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
SITE_DIR = BASE_DIR / "docs"
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)

POSES = 4
JPEG_PREFIX = "data:image/jpeg;base64,"
MAX_PHOTO_CHARS = 400_000          # ~300 KB per photo is plenty
SESSION_TTL_SECONDS = 7 * 24 * 3600  # links last a week
ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{6,16}$")
B64_PATTERN = re.compile(r"^[A-Za-z0-9+/]+={0,2}$")

_lock = threading.Lock()

app = FastAPI(title="Other Half Photobooth")

# Lets a copy of the site on GitHub Pages talk to this API if you host it elsewhere.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class Half(BaseModel):
    """One person's half of the strip: four JPEG data URLs."""

    photos: list[str]
    city: str = Field("", max_length=40)

    @field_validator("photos")
    @classmethod
    def check_photos(cls, photos: list[str]) -> list[str]:
        if len(photos) != POSES:
            raise ValueError(f"exactly {POSES} photos are required")
        for photo in photos:
            body = photo[len(JPEG_PREFIX):]
            if (
                not photo.startswith(JPEG_PREFIX)
                or len(photo) > MAX_PHOTO_CHARS
                or not B64_PATTERN.match(body)
            ):
                raise ValueError("each photo must be a JPEG data URL under 300 KB")
        return photos


class FirstHalf(Half):
    """The first person also picks the film filter for the whole strip."""

    filter: Literal["bw", "sepia", "faded", "flash"] = "bw"


def _public(session_id: str, session: dict) -> dict:
    return {
        "id": session_id,
        "a": session["a"],
        "b": session["b"],
        "cityA": session.get("cityA", ""),
        "cityB": session.get("cityB", ""),
        "filter": session.get("filter", "bw"),
    }


def _session_path(session_id: str) -> Path:
    if not ID_PATTERN.match(session_id):
        raise HTTPException(status_code=404, detail="Booth not found.")
    return DATA_DIR / f"{session_id}.json"


def _load(session_id: str) -> dict:
    path = _session_path(session_id)
    if not path.exists():
        raise HTTPException(status_code=404, detail="This booth link has expired or never existed.")
    return json.loads(path.read_text(encoding="utf-8"))


def _save(session_id: str, session: dict) -> None:
    _session_path(session_id).write_text(json.dumps(session), encoding="utf-8")


def _purge_old_sessions() -> None:
    cutoff = time.time() - SESSION_TTL_SECONDS
    for path in DATA_DIR.glob("*.json"):
        if path.stat().st_mtime < cutoff:
            path.unlink(missing_ok=True)


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}


@app.post("/api/sessions", status_code=201)
def create_session(half: FirstHalf) -> dict:
    """The first person uploads their half and gets a short share id."""
    with _lock:
        _purge_old_sessions()
        session_id = secrets.token_urlsafe(6)
        while (DATA_DIR / f"{session_id}.json").exists():
            session_id = secrets.token_urlsafe(6)
        _save(session_id, {
            "a": half.photos,
            "b": None,
            "cityA": half.city.strip(),
            "cityB": "",
            "filter": half.filter,
            "created": time.time(),
        })
    return {"id": session_id}


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str) -> dict:
    return _public(session_id, _load(session_id))


@app.get("/api/sessions/{session_id}/status")
def session_status(session_id: str) -> dict:
    """Cheap endpoint the first person's page polls while waiting."""
    session = _load(session_id)
    return {"complete": session["b"] is not None}


@app.post("/api/sessions/{session_id}/join")
def join_session(session_id: str, half: Half) -> dict:
    """The second person adds their half. Each booth can only be completed once."""
    with _lock:
        session = _load(session_id)
        if session["b"] is not None:
            raise HTTPException(status_code=409, detail="Someone already filled in this half.")
        session["b"] = half.photos
        session["cityB"] = half.city.strip()
        session["completed"] = time.time()
        _save(session_id, session)
    return {"id": session_id}


# The website itself. Mounted last so the /api routes above take priority.
app.mount("/", StaticFiles(directory=SITE_DIR, html=True), name="site")

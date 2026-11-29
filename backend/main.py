import hashlib, hmac, io, os, secrets, sqlite3, time, uuid
from contextlib import asynccontextmanager
from pathlib import Path
import jwt
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from PIL import Image
from pydantic import BaseModel
from services.model_service import service

SECRET = os.getenv("JWT_SECRET", "change-me-in-production")
DB = os.getenv("DB_PATH", "app.db")
UPLOADS = Path(os.getenv("UPLOAD_DIR", "uploads")); UPLOADS.mkdir(exist_ok=True)
MAX_BYTES, TYPES = 5 * 1024 * 1024, {"image/jpeg", "image/png", "image/webp"}
bearer = HTTPBearer(auto_error=False)


def db():
    c = sqlite3.connect(DB); c.row_factory = sqlite3.Row; return c


@asynccontextmanager
async def lifespan(app):
    with db() as c:
        c.execute("CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, email TEXT, pw TEXT, created REAL)")
        c.execute("CREATE TABLE IF NOT EXISTS captions(id INTEGER PRIMARY KEY, user_id INT, file TEXT, caption TEXT, secs REAL, created REAL)")
    service.load()
    yield


app = FastAPI(title="AI Visual Assistant", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "*").split(","), allow_methods=["*"], allow_headers=["*"])


def hash_pw(pw, salt=None):
    salt = salt or secrets.token_hex(16)
    return salt + "$" + hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 200_000).hex()


def check_pw(pw, stored):
    return hmac.compare_digest(hash_pw(pw, stored.split("$")[0]), stored)


def user_id(cred: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not cred:
        return None
    try:
        return jwt.decode(cred.credentials, SECRET, algorithms=["HS256"])["uid"]
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired token")


def need_user(uid=Depends(user_id)):
    if uid is None:
        raise HTTPException(401, "Login required")
    return uid


class Auth(BaseModel):
    username: str
    password: str
    email: str = ""


def token_for(uid, name):
    return {"token": jwt.encode({"uid": uid, "exp": time.time() + 7 * 86400}, SECRET, algorithm="HS256"), "username": name}


@app.get("/api/health")
def health():
    return {"model_ready": service.ready, "detail": service.error}


@app.post("/api/auth/register")
def register(a: Auth):
    if len(a.username) < 3 or len(a.password) < 6:
        raise HTTPException(400, "Username >=3 chars, password >=6 chars")
    try:
        with db() as c:
            cur = c.execute("INSERT INTO users(username,email,pw,created) VALUES(?,?,?,?)", (a.username, a.email, hash_pw(a.password), time.time()))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "Username taken")
    return token_for(cur.lastrowid, a.username)


@app.post("/api/auth/login")
def login(a: Auth):
    row = db().execute("SELECT * FROM users WHERE username=?", (a.username,)).fetchone()
    if not row or not check_pw(a.password, row["pw"]):
        raise HTTPException(401, "Wrong username or password")
    return token_for(row["id"], row["username"])


@app.post("/api/caption/generate")
async def generate(file: UploadFile = File(...), uid=Depends(user_id)):
    if file.content_type not in TYPES:
        raise HTTPException(415, "Use JPG, PNG or WebP")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Max 5 MB")
    try:
        Image.open(io.BytesIO(data)).verify()
    except Exception:
        raise HTTPException(400, "Not a valid image")
    if not service.ready:
        raise HTTPException(503, service.error or "Model not loaded")
    caption, secs = service.caption(data)
    cid = None
    if uid is not None:  # guests get a caption but nothing is stored
        name = f"{uuid.uuid4().hex}.jpg"
        Image.open(io.BytesIO(data)).convert("RGB").save(UPLOADS / name, quality=85)
        with db() as c:
            cid = c.execute("INSERT INTO captions(user_id,file,caption,secs,created) VALUES(?,?,?,?,?)", (uid, name, caption, secs, time.time())).lastrowid
    return {"success": True, "caption": caption, "seconds": secs, "id": cid}


@app.get("/api/caption/history")
def history(uid=Depends(need_user)):
    rows = db().execute("SELECT id,caption,secs,created FROM captions WHERE user_id=? ORDER BY id DESC", (uid,)).fetchall()
    return [dict(r) for r in rows]


def own(cid, uid):
    r = db().execute("SELECT * FROM captions WHERE id=? AND user_id=?", (cid, uid)).fetchone()
    if not r:
        raise HTTPException(404, "Not found")
    return r


@app.get("/api/caption/{cid}")
def one(cid: int, uid=Depends(need_user)):
    return dict(own(cid, uid))


@app.get("/api/caption/{cid}/image")
def image(cid: int, token: str):
    try:
        uid = jwt.decode(token, SECRET, algorithms=["HS256"])["uid"]
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid token")
    return FileResponse(UPLOADS / own(cid, uid)["file"])


@app.delete("/api/caption/{cid}")
def delete(cid: int, uid=Depends(need_user)):
    r = own(cid, uid)
    (UPLOADS / r["file"]).unlink(missing_ok=True)
    with db() as c:
        c.execute("DELETE FROM captions WHERE id=?", (cid,))
    return {"success": True}


@app.get("/api/user/profile")
def profile(uid=Depends(need_user)):
    c = db()
    u = c.execute("SELECT username,email,created FROM users WHERE id=?", (uid,)).fetchone()
    n = c.execute("SELECT COUNT(*) FROM captions WHERE user_id=?", (uid,)).fetchone()[0]
    return {**dict(u), "total_captions": n}

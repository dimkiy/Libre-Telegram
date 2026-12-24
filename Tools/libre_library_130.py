"""Libre 1.3.0. Run as root with python3 on the Libre VPS."""
from pathlib import Path
import os, subprocess, time, sys, shutil, tempfile
MODULE = r'''# Libre 1.3.0 plug-in library
import base64
import io
import unicodedata

db.executescript("""
CREATE TABLE IF NOT EXISTS libre_library(
    id TEXT PRIMARY KEY, owner INTEGER NOT NULL, name TEXT NOT NULL,
    description TEXT NOT NULL, category INTEGER NOT NULL, version TEXT NOT NULL,
    source TEXT NOT NULL, shots TEXT NOT NULL, count INTEGER NOT NULL,
    updated INTEGER NOT NULL, UNIQUE(owner, name)
);
CREATE INDEX IF NOT EXISTS library_latest ON libre_library(updated DESC,id);
""")
_image_slots = asyncio.Semaphore(2)


def library_images(images):
    from PIL import Image
    result = []
    for encoded in images:
        if not isinstance(encoded, str) or len(encoded) > 220000:
            raise ValueError("size")
        with Image.open(io.BytesIO(base64.b64decode(encoded, validate=True)), formats=["JPEG"]) as image:
            if max(image.size) > 1200:
                raise ValueError("size")
            clean = image.convert("RGB")
            clean.info.clear()
            output = io.BytesIO()
            for quality in (89, 75, 55, 35):
                output.seek(0)
                output.truncate()
                clean.save(output, format="JPEG", quality=quality)
                if output.tell() <= 165000:
                    break
            else:
                raise ValueError("size")
            result.append(base64.b64encode(output.getvalue()).decode("ascii"))
    return result


@need_user
async def community_library(request):
    uid = request["uid"]
    key = request.query.get("id", "")
    def reply(data, status=200):
        return web.json_response(data, status=status, headers={"Cache-Control": "no-store"})

    if request.method == "GET":
        if key:
            row = db.execute("SELECT owner,name,description,category,version,source,shots FROM libre_library WHERE id=?", (key,)).fetchone()
            if not row:
                return reply({"error": "missing"}, 404)
            return reply(dict(id=key, mine=row[0]==uid, name=row[1], description=row[2],
                              category=row[3], version=row[4], source=row[5], shots=json.loads(row[6])))
        offset = request.query.get("offset", "0")
        if not re.fullmatch("[0-9]{1,7}", offset):
            return reply({"error":"offset"}, 400)
        rows = db.execute("""SELECT id,owner,name,description,category,version,count
                             FROM libre_library ORDER BY updated DESC,id LIMIT 31 OFFSET ?""", (int(offset),)).fetchall()
        return reply({"items": [dict(id=r[0], mine=r[1]==uid, name=r[2], description=r[3],
                                      category=r[4], version=r[5], count=r[6]) for r in rows[:30]],
                      "more": len(rows)>30})
    if request.method == "DELETE":
        if not db.execute("DELETE FROM libre_library WHERE id=? AND owner=?", (key,uid)).rowcount:
            return reply({"error":"missing"}, 404)
        return reply({"ok":True})

    if limited(("library",uid), 10):
        return reply({"error":"rate"}, 429)
    if request.content_length is None or request.content_length > 850000:
        return reply({"error":"size"}, 413)
    try:
        data = await request.json()
        if not isinstance(data,dict) or set(data) != {"id","category","description","version","source","shots"}:
            raise ValueError()
        key, category, description, version, source, images = (data[k] for k in ("id","category","description","version","source","shots"))
        if not all(isinstance(s,str) for s in (description,version,key,source)):
            raise ValueError()
        if key and not re.fullmatch("[0-9a-f]{24}", key):
            raise ValueError()
        description = description.strip()
        if (not description or len(description)>800 or not re.fullmatch("[0-9][0-9A-Za-z.+-]{0,15}",version)
                or type(category)!=int or not 0<=category<=5 or not isinstance(images,list) or len(images)>3):
            raise ValueError()
        if any(c not in "\n\t" and unicodedata.category(c) in ("Cc","Cs") for c in description):
            raise ValueError()
        if js_plugin_ok(source):
            name = json.loads(source.partition("\n")[0][3:])["name"].strip()
        elif script_ok(source):
            name = source.split("\n")[1][5:].strip()
        else:
            raise ValueError()
        if images:
            async with _image_slots:
                from PIL import Image
                try:
                    images = await asyncio.to_thread(library_images, images)
                except Image.DecompressionBombError as exc:
                    raise ValueError() from exc
    except (ValueError, OSError, SyntaxError, RecursionError, TypeError, OverflowError):
        return reply({"error":"format"},400)
    values = (name,description,category,version,source,json.dumps(images),len(images),now())
    try:
        if key:
            if not db.execute("""UPDATE libre_library SET name=?,description=?,category=?,version=?,source=?,shots=?,count=?,updated=?
                               WHERE id=? AND owner=?""",values+(key,uid)).rowcount:
                return reply({"error":"missing"},404)
        else:
            if db.execute("SELECT COUNT(*) FROM libre_library WHERE owner=?", (uid,)).fetchone()[0]>=12:
                return reply({"error":"quota"},409)
            key = secrets.token_hex(12)
            db.execute("INSERT INTO libre_library VALUES(?,?,?,?,?,?,?,?,?,?)",(key,uid)+values)
    except sqlite3.IntegrityError:
        return reply({"error":"duplicate"},409)
    return reply({"id":key})


'''

def upgrade(src):
    if "async def community_library(" in src:
        return src
    def put(old, new):
        nonlocal src
        if old not in src:
            raise RuntimeError("Unrecognized Libre server. No changes installed: "+old)
        src = src.replace(old,new,1)
    marker = '@need_user\nasync def community_scripts(request):'
    put(marker, MODULE+marker)
    marker = '        app.router.add_route(method, "/v1/community/scripts", community_scripts)'
    put(marker, marker+'\n        app.router.add_route(method, "/v1/community/library", community_library)')
    marker = '    db.execute("DELETE FROM community_scripts WHERE uid=?", (uid,))'
    put(marker, marker+'\n    db.execute("DELETE FROM libre_library WHERE owner=?", (uid,))')
    marker = '        "community_scripts": [r[0] for r in q("SELECT src FROM community_scripts WHERE uid=?", uid)],'
    put(marker, marker+'\n        "library": [dict(id=r[0],name=r[1],description=r[2],version=r[3],source=r[4],shots=json.loads(r[5]),category=r[6]) for r in q("SELECT id,name,description,version,source,shots,category FROM libre_library WHERE owner=?",uid)],')
    compile(src, 'server.py', 'exec')
    return src

def deploy():
    target=Path('/opt/libre/server.py')
    python='/opt/libre/venv/bin/python'
    src=target.read_text(encoding="utf-8")
    new=upgrade(src)
    if src==new:
        print("Already installed")
        return
    subprocess.run([python,"-m","pip","install","Pillow>=12"],check=True)
    subprocess.run([python,"-c","from PIL import Image; assert Image.core.jpeglib_version"],check=True)
    env=dict(os.environ,BOT_TOKEN="test",PUBLIC_URL="https://example.invalid")
    with tempfile.TemporaryDirectory() as sandbox:
        env["LIBRE_DATA"]=sandbox
        subprocess.run([python,"-c","exec(compile(__import__('sys').stdin.read(), 'server.py', 'exec'), {'__name__':'library_check', '__file__':'/opt/libre/server.py'})"],input=new,text=True,env=env,check=True)
    backup=target.with_name("server-before-130-"+str(time.time_ns())+".py")
    shutil.copy2(target,backup)
    os.chown(backup,target.stat().st_uid,target.stat().st_gid)
    print("Backup:",backup)
    with tempfile.NamedTemporaryFile(dir=target.parent,delete=False) as fh:
        fh.write(new.encode())
        os.fchown(fh.fileno(),target.stat().st_uid,target.stat().st_gid)
        os.fchmod(fh.fileno(),target.stat().st_mode & 0o777)
    os.replace(fh.name,target)
    try:
        subprocess.run(["systemctl","restart","libre"],check=True)
        for _ in range(12):
            time.sleep(1)
            r=subprocess.run(["curl","-s","--max-time","4","-o","/dev/null","-w","%{http_code}","https://api.bestfork.online/v1/community/library"],capture_output=True,text=True)
            if r.stdout=="401":
                print("Libre library is online")
                return
        raise RuntimeError("Library health check failed")
    except BaseException:
        os.replace(backup,target)
        subprocess.run(["systemctl","restart","libre"],check=True)
        raise

if __name__=="__main__":
    deploy()

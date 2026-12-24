"""Isolated Libre library API checks. Requires aiohttp and Pillow."""
import asyncio, base64, io, os, sys, tempfile, logging
from pathlib import Path
from aiohttp.test_utils import TestClient, TestServer
from PIL import Image

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/"server" if (root/"server/server.py").exists() else root.parent/"libre-server"))

async def run(s):
    app=s.web.Application()
    path="/v1/community/library"
    for method in ("GET","PUT","DELETE"):
        app.router.add_route(method,path,s.community_library)
    for i in (1,2):
        s.db.execute("INSERT INTO tokens(hash,user_id,created) VALUES(?,?,?)",(s.sha(str(i)),i,s.now()))
    a={"Authorization":"Bearer 1"}
    b={"Authorization":"Bearer 2"}
    photo=io.BytesIO()
    Image.new("RGB",(480,900),"red").save(photo,"JPEG",comment=b"personal")
    image=base64.b64encode(photo.getvalue()).decode()
    src='// {"api":1,"name":"Test"}\nfunction run(){return {text:"ok"}}'
    data=dict(id="",description="Demo",version="1.0",category=0,source=src,shots=[image]*3)
    async with TestClient(TestServer(app)) as c:
        assert (await c.get(path)).status==401
        async def put(obj,headers=a,status=200):
            r=await c.put(path,json=obj,headers=headers)
            assert r.status==status,(r.status,await r.text())
            return await r.json()
        key=(await put(data))["id"]
        await put(data,status=409)
        await put(dict(data,source=src.replace("Test","Second"),shots=[]))
        rows=(await (await c.get(path,headers=b)).json())["items"]
        assert len(rows)==2 and all(not x["mine"] and not {"owner","source","shots"}.intersection(x) for x in rows)
        link=path+"?id="+key
        d=await (await c.get(link,headers=a)).json()
        assert d["mine"] and d["source"]==src and len(d["shots"])==3
        for shot in d["shots"]:
            raw=base64.b64decode(shot)
            assert b"personal" not in raw
            Image.open(io.BytesIO(raw)).verify()
        await put(dict(data,id=key),b,404)
        assert (await c.delete(link,headers=b)).status==404
        await put(dict(data,id=key,description="Edited",shots=[]))
        assert (await (await c.get(link,headers=b)).json())["description"]=="Edited"
        for change in [dict(shots=[image]*4),dict(shots=["bad"]),dict(description=" "),dict(category=8),dict(source="bad"),dict(version="")]:
            await put(dict(data,**change),b,400)
        assert (await c.delete(link,headers=a)).status==200
        assert (await c.get(link,headers=b)).status==404
        print("PASS: auth, 2 listings, detail, 3 screenshots, metadata, ownership, updates, validation, removal")

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp:
        os.environ.update(LIBRE_DATA=tmp,BOT_TOKEN="test",PUBLIC_URL="https://example.invalid")
        import server
        logging.disable(logging.INFO)
        try: asyncio.run(run(server))
        finally: server.db.close()

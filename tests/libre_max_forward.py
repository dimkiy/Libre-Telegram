"""Check MAX delivery with an isolated database and simulated Telegram responses."""
import asyncio
import os
import sys
import tempfile
from pathlib import Path
from aiohttp.test_utils import TestClient, TestServer

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "server" if (root / "server").exists() else root.parent / "libre-server"))

async def run(s):
    app = s.web.Application()
    path = "/v1/max/forward"
    app.router.add_post(path, s.max_forward)
    s.db.execute("INSERT INTO tokens(hash,user_id,created) VALUES(?,?,?)", (s.sha("test"), 101, s.now()))
    calls = []
    async def fake_send(uid, text):
        calls.append((uid, text))
        return status, data
    s.tg_send = fake_send
    async with TestClient(TestServer(app)) as c:
        headers = {"Authorization":"Bearer test"}
        assert (await c.post(path, json={})).status == 401
        assert (await c.post(path, json={}, headers=headers)).status == 400
        assert not calls
        for status, data, expected in [
            (200, {"ok":True}, 200),
            (403, {}, 409),
            (400, {"description":"chat not found"}, 409),
            (-1, {}, 502),
        ]:
            resp = await c.post(path, json={"chat":"Room","from":"User","text":"Hi"}, headers=headers)
            assert resp.status == expected, (resp.status, await resp.text())
            assert calls[-1] == (101,"MAX · Room\nUser: Hi")
        assert len(calls) == 4
        print("MAX authentication, routing, formatting, blocked bot and errors OK")

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        os.environ.update(LIBRE_DATA=tmp, BOT_TOKEN="test", PUBLIC_URL="https://example.invalid")
        import server
        try:
            asyncio.run(run(server))
        finally:
            server.db.close()

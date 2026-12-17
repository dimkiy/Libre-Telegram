from pathlib import Path

import tempfile,subprocess,os
root=Path(__file__).resolve().parents[1]
base=root/'TMessagesProj/src/main/java/org/telegram/messenger'
s=(base/'LibrePlugin.java').read_text('utf8')
r=(base/'LibreRules.java').read_text('utf8')
with tempfile.TemporaryDirectory() as d:
 p=Path(d)
 (p/'LibrePlugin.java').write_text('package org.telegram.messenger;\nimport org.json.*;\n'+s[s.index('public final class LibrePlugin'):s.index('    public static SharedPreferences prefs')]+s[s.index('    public String editable'):s.index('    public interface Reply')]+'}',encoding='utf8')
 (p/'LibreRules.java').write_text(r[:r.index('    private static final class Snapshot')].replace('import android.content.SharedPreferences;','')+'}',encoding='utf8')
 (p/'Test.java').write_text(r'''package org.telegram.messenger;
import org.json.*;
class SharedPreferences extends java.util.HashMap<String,Object>{
 boolean contains(String k){return containsKey(k);}
 boolean getBoolean(String k,boolean def){return (boolean)getOrDefault(k,def);}
}
class Test{
 public static void main(String[] args)throws Exception{
 SharedPreferences prefs=new SharedPreferences();
 String id="module:sample";
 prefs.put(id,"code");
 for(int i=8;i<LibreRules.KEYS.length;i++){
    assert !LibreRules.allowed(prefs,id,i);
    prefs.put(LibreRules.grant(id,i),true);
    assert LibreRules.allowed(prefs,id,i);
    for(int j=0;j<LibreRules.KEYS.length;j++)if(i!=j)assert !LibreRules.allowed(prefs,id,j);
    prefs.put(id+"_enabled",false);
    assert !LibreRules.allowed(prefs,id,i);
    prefs.remove(id+"_enabled");
    prefs.remove(LibreRules.grant(id,i));
    assert !LibreRules.allowed(prefs,id,i);
 }
 for(String src:LibreLocal.EXAMPLES){
 LibrePlugin m=new LibrePlugin(src);
 assert new LibrePlugin(m.source).local!=null;
 assert new LibrePlugin(m.editable()).local!=null;
 if(m.rules.blocks!=null){
    assert m.rules.blocks.length()==8;
    for(int cap=8;cap<=16;cap++)assert m.rules.requested[cap];
    assert m.rules.radius==19 && m.rules.duration==360;
    assert new LibrePlugin(m.editable()).rules.tab.equals("Pulse");
 }
 System.out.println(java.util.Base64.getEncoder().encodeToString(m.source.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
 JSONObject a=new JSONObject().put("event","open").put("state",new JSONObject());
 JSONObject result=m.local.run(a);
 assert result.has("text");
 if(m.draft)assert m.local.run(a.put("event","draft").put("input"," a   b  ")).getString("text").equals("a b");
 if(m.rules.requested[4]){
 for(int i=0;i<3;i++){
 result=m.local.run(a.put("event","action").put("action",i).put("state",result.getJSONObject("state")));
 assert result.getJSONObject("state").getInt("n")== (i==0?1:0);
 }}
 }
 for(String bad:new String[]{"{}","{\"name\":\"x\",\"unknown\":3}","{\"name\":\"x\",\"buttons\":[\"x\"]}","{\"name\":\"x\",\"feed\":\"invalid\"}"}){
 try{new LibrePlugin(bad);throw new AssertionError();}catch(JSONException ok){}
 }
 assert new LibrePlugin(LibrePlugin.EXAMPLE).local==null;
 assert new LibrePlugin(LibrePlugin.DEMO).local==null;
 }}''',encoding='utf8')
 jar=os.environ["ANDROID_JSON_JAR"]
 jbr=str(Path(os.environ["JAVA_HOME"])/"bin")+"/"
 subprocess.run([jbr+'javac.exe','-encoding','UTF-8','-d',d,'-cp',jar,str(base/'LibreLocal.java'),*map(str,p.glob('*.java'))],check=True)
 out=subprocess.check_output([jbr+'java.exe','-Dfile.encoding=UTF-8','-ea','-cp',jar+';'+d,'org.telegram.messenger.Test'])
 print("Java OK",len(out.splitlines()))
 import sys
 sys.path.insert(0,str(root/'server' if (root/'server/server.py').exists() else root.parent/'libre-server'))
 os.environ.update(BOT_TOKEN='test',PUBLIC_URL='https://example.invalid',LIBRE_DATA=d)
 import server

 import asyncio
 from aiohttp.test_utils import TestClient,TestServer
 async def check():
  app=server.web.Application()
  path='/v1/community/scripts'
  for m in ['GET','PUT','DELETE']:app.router.add_route(m,path,server.community_scripts)
  for i in [1001,1002]:server.db.execute('INSERT INTO tokens(hash,user_id,created) VALUES(?,?,?)',(server.sha(str(i)),i,server.now()))
  async with TestClient(TestServer(app)) as c:
   async def req(m,i,**kw):
    resp=await c.request(m,path,headers={'Authorization':'Bearer '+str(i)},**kw)
    assert resp.status==200,resp.status
    return await resp.json()
   for x in out.decode('ascii').splitlines():
    src=__import__('base64').b64decode(x).decode('utf8')
    assert (await req("PUT",1001,json={"source":src}))['mine']
    assert (await req("GET",1002))=={'items':[src],'mine':False}
   await req("DELETE",1001)
   assert not (await req('GET',1002))['items']
   print('catalog OK')
 try:asyncio.run(check())
 finally:server.db.close()

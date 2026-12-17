package org.telegram.messenger;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.javascriptengine.IsolateStartupParameters;
import androidx.javascriptengine.JavaScriptSandbox;
import androidx.javascriptengine.JavaScriptIsolate;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.concurrent.Executor;
import org.json.*;

public final class LibrePlugin {
    public static final String EXAMPLE =
        "// {\"api\":1,\"name\":\"Чистый текст\",\"draft\":true,\"options\":[\"Убрать двойные пробелы\",\"Убрать пробелы по краям\"]}\n"+
        "function run({event, input, settings, state, action}) {\n"+
        "  if (event === 'draft') {\n"+
        "    let text = input;\n"+
        "    if (settings[0]) text = text.replace(/[ \\t]+/g,' ');\n"+
        "    if (settings[1]) text = text.trim();\n"+
        "    return {text};\n"+
        "  }\n"+
        "  return {text:'Открой меню чата → Расширения для черновика. Настройки доступны после установки.'};\n}";
    public final String source,name;
    public final boolean draft;
    public final LibreRules rules;
    public final LibreLocal local;
    public static final String DEMO="// {\"api\":1,\"name\":\"Северное сияние\",\"draft\":true,\"options\":[]}\n// libre {\"theme\":{\"accent\":\"#907AFF\",\"round\":0.28},\"motion\":{\"press\":0.93,\"travel\":1.3},\"menu\":\"Мой день\",\"profile\":\"#36BCAF\",\"player\":{\"accent\":\"#67D5CF\",\"cover\":0.85},\"feed\":\"base media fresh * 2 * +\"}\nfunction run({event,action,input,state}) {\n  if(event===\"draft\") return {text:input.trim().replace(/ {2,}/g,\" \")};\n  const lines=[\"Время для музыки\",\"Сделай паузу\",\"Включи любимый трек\"];\n  const index=((state.index||0)+(event===\"action\"?1:0))%lines.length;\n  return {text:lines[index],buttons:[\"Следующая фраза\"],state:{index}};\n}";
    public final JSONArray options;
    public LibrePlugin(String code) throws JSONException {
        if(code!=null&&!code.startsWith("// "))code=LibreLocal.normalize(code);
        if(code==null || code.length()>16384 || !code.startsWith("// ") || code.indexOf('\n')<4)
            throw new JSONException("Нужен заголовок // JSON и функция run");
        source=code;
        JSONObject m;
        try{
            if(code.indexOf('\n')>2048)throw new JSONException("Слишком длинный заголовок");
            m=new JSONObject(code.substring(3,code.indexOf('\n')));
        }catch(StackOverflowError e){throw new JSONException("Слишком глубокая вложенность");}
        name=m.getString("name").trim();
        if(m.optInt("api")!=1 || !label(name))throw new JSONException("Проверь api и name");
        try{rules=new LibreRules(code,name,m.optBoolean("draft",false));}
        catch(StackOverflowError e){throw new JSONException("Слишком глубокая вложенность");}
        draft=m.optBoolean("draft",false);
        try{local=LibreLocal.parse(code,draft);}catch(StackOverflowError e){throw new JSONException("Слишком глубокая вложенность");}
        if(code.substring(code.indexOf('\n')).trim().isEmpty())throw new JSONException("Нет кода плагина");
        options=m.has("options")?m.getJSONArray("options"):new JSONArray();
        if(options.length()>8)throw new JSONException("Максимум 8 настроек");
        for(int i=0;i<options.length();i++)if(!label(options.getString(i)))throw new JSONException("Проверь названия настроек");
    }
    public static boolean label(String s){return !s.isEmpty() && s.length()<=48 && !s.matches("(?s).*[\\p{Cc}\\p{Cf}].*");}
    public static SharedPreferences prefs(int account){
        return ApplicationLoader.applicationContext.getSharedPreferences("libre_js_"+UserConfig.getInstance(account).getClientUserId(),0);
    }
    public String editable(){
        if(local==null)return source;
        try{
            String[] parts=source.split("\n",3);
            JSONObject doc=new JSONObject(parts[2].substring(9));
            doc.put("api",2);
            doc.put("name",name);
            JSONObject style=new JSONObject(parts[1].substring(9));
            java.util.Iterator<String> keys=style.keys();
            while(keys.hasNext()){
                String k=keys.next();
                doc.put(k,style.get(k));
            }
            return doc.toString(2);
        }catch(Exception ignored){return source;}
    }
    public interface Reply { void done(JSONObject output,String error); }
    private boolean permitted(SharedPreferences p,String id,String event){
        return id==null || source.equals(p.getString(id,null)) && p.getBoolean(id+"_enabled",true)
            && (!"draft".equals(event)||LibreRules.allowed(p,id,LibreRules.DRAFT));
    }
    public void execute(SharedPreferences prefs,String id,String event,int action,String input,JSONObject preview,Reply cb){
        if(local==null && Build.VERSION.SDK_INT<26){cb.done(null,"Требуется Android 8 или новее");return;}
        if("draft".equals(event) && !draft){cb.done(null,"Нет разрешения на черновик");return;}
        if(!permitted(prefs,id,event)){cb.done(null,"Проверь разрешения плагина");return;}
        if(input.length()>8192){cb.done(null,"Текст длиннее 8192 символов");return;}
        try {
            JSONObject args=new JSONObject();
            JSONArray settings=new JSONArray();
            for(int i=0;i<options.length();i++)settings.put(id==null||prefs.getBoolean(id+"_opt"+i,true));
            args.put("settings",settings).put("event",event).put("action",action).put("input",input);
            args.put("state",preview!=null?preview:new JSONObject(id==null||"draft".equals(event)?"{}":prefs.getString(id+"_state","{}")));
            if(local!=null){
                JSONObject answer=local.run(args);
                cb.done(answer,null);
                return;
            }
            String js="(function(){'use strict';\n"+source+"\n;return JSON.stringify(run("+args.toString().replace("\u2028","\\u2028").replace("\u2029","\\u2029")+"));})()";
            new Engine().start(js,(out,error)->{
                if(permitted(prefs,id,event))cb.done(out,error);
                else cb.done(null,"Плагин отключён или доступ отозван");
            });
        } catch(Exception | LinkageError ex){cb.done(null,"Не удалось запустить изолированный процесс");}
    }

    public static void probe(Reply cb){
        if(Build.VERSION.SDK_INT<26){cb.done(null,"JavaScript требует Android 8 или новее");return;}
        try{
            new Engine().start("JSON.stringify({text:'JavaScript работает',state:{n:2+2}})",cb);
        }catch(Exception|LinkageError error){cb.done(null,"Недоступна изоляция WebView");}
    }

    private static final class Engine {
        static boolean running;
        final Handler handler=new Handler(Looper.getMainLooper());
        final Executor executor=handler::post;
        JavaScriptSandbox box;
        JavaScriptIsolate isolate;
        Reply reply;
        final Runnable timeout=()->finish(null,"Превышено время выполнения");
        void start(String code,Reply cb){
            if(running){cb.done(null,"Дождись завершения предыдущего вызова");return;}
            if(!JavaScriptSandbox.isSupported()){cb.done(null,"Обнови Android System WebView для запуска расширений");return;}
            running=true;
            reply=cb;
            handler.postDelayed(timeout,6000);
            try{
                ListenableFuture<JavaScriptSandbox> future=JavaScriptSandbox.createConnectedInstanceAsync(ApplicationLoader.applicationContext);
                future.addListener(()->{
                    try{
                        box=future.get();
                        if(reply==null){box.close();return;}
                        if(!box.isFeatureSupported(JavaScriptSandbox.JS_FEATURE_ISOLATE_TERMINATION)
                          || !box.isFeatureSupported(JavaScriptSandbox.JS_FEATURE_ISOLATE_MAX_HEAP_SIZE)){
                            finish(null,"WebView не поддерживает ограничения памяти и времени");return;
                        }
                        IsolateStartupParameters limits=new IsolateStartupParameters();
                        limits.setMaxHeapSizeBytes(16L*1024*1024);
                        limits.setMaxEvaluationReturnSizeBytes(65536);
                        isolate=box.createIsolate(limits);
                        handler.removeCallbacks(timeout);
                        handler.postDelayed(timeout,2000);
                        ListenableFuture<String> result=isolate.evaluateJavaScriptAsync(code);
                        result.addListener(()->{
                            if(reply==null)return;
                            try {
                                String raw=result.get();
                                if(raw.length()>32768)throw new JSONException("size");
                                JSONObject out=new JSONObject(raw);
                                if(out.optString("text").length()>8192 || out.optString("state").length()>4096)
                                    throw new JSONException("length");
                                JSONArray buttons=out.optJSONArray("buttons");
                                if(!(out.opt("text") instanceof String) && buttons==null && !out.has("state"))
                                    throw new JSONException("Пустой результат");
                                if(out.has("state") && out.optJSONObject("state")==null || out.has("buttons") && (buttons==null || buttons.length()>8))
                                    throw new JSONException("Неверный формат state или buttons");
                                if(buttons!=null)for(int i=0;i<buttons.length();i++)if(!label(buttons.getString(i)))throw new JSONException("Проверь кнопки");
                                finish(out,null);
                            }catch(Exception | StackOverflowError e){Throwable cause=e.getCause()==null?e:e.getCause();
                                String type=cause.getClass().getSimpleName();
                                finish(null,"Ошибка JavaScript · "+type+". Проверь функцию run и формат результата.");}
                        },executor);
                    }catch(Exception | LinkageError e){finish(null,"Не удалось создать изолят WebView");}
                },executor);
            }catch(Exception | LinkageError e){finish(null,"WebView недоступен");}
        }
        void finish(JSONObject data,String error){
            Reply cb=reply;
            if(cb==null)return;
            reply=null;
            handler.removeCallbacks(timeout);
            try{if(isolate!=null)isolate.close();}catch(Exception ignored){}
            try{if(box!=null)box.close();}catch(Exception ignored){}
            running=false;
            cb.done(data,error);
        }
    }
}
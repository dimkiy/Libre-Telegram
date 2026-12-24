package org.telegram.messenger;

import android.content.SharedPreferences;
import java.util.*;
import org.json.*;

/** Only native, validated, bounded declarations enter drawing and ranking paths. */
public final class LibreRules {
    public static final String[] KEYS={"theme","motion","widget","player","menu","profile","feed","draft","screen","tab","chat","animation","layout","stats","playback","events","navigate"};
    public static final String[] NAMES={"Цвета и нижняя панель","Анимации Libre","Виджет над чатами","Оформление плеера","Кнопка в меню чатов","Оформление профиля","Сортировка «Для вас»","Обработка черновика по запросу","Собственный экран","Ярлык в нижней панели","Цвет и форма сообщений","Анимация экрана","Компоновка профиля Libre","Итоги музыки на экране","Текущий трек и управление музыкой","Считать открытия чатов и ленты","Кнопки перехода по Libre"};
    public static final int THEME=0,MOTION=1,WIDGET=2,PLAYER=3,MENU=4,PROFILE=5,FEED=6,DRAFT=7,
        SCREEN=8,TAB=9,CHAT=10,ANIMATION=11,LAYOUT=12,STATS=13,PLAYBACK=14,EVENTS=15,NAVIGATE=16;
    public JSONArray blocks;
    public String tab,icon,layout;
    public int incoming,outgoing,radius,duration;
    public boolean noTail;
    public float[] scales,offsets;
    private static float[] frames(JSONObject o,String k,float lo,float hi,float end)throws JSONException{
        JSONArray a=o.getJSONArray(k);
        if(a.length()<2||a.length()>12)throw new JSONException(k);
        float[] values=new float[a.length()];
        for(int i=0;i<values.length;i++){
            double v=a.getDouble(i);
            if(!(v>=lo&&v<=hi))throw new JSONException(k);
            values[i]=(float)v;
        }
        if(values[values.length-1]!=end)throw new JSONException("Последнее значение "+k+" должно быть "+end);
        return values;
    }
    public final boolean[] requested=new boolean[KEYS.length];
    public int accent,player,profile;
    public float round=.40f, press=.955f, travel=1f, cover=1f;
    public String widget="",menu="";
    public Formula formula;
    public final String title;
    public String id;
    private static String label(JSONObject o,String key)throws JSONException {
        Object value=o.get(key);
        if(!(value instanceof String)||!LibrePlugin.label((String)value)||((String)value).trim().isEmpty())throw new JSONException(key);
        return ((String)value).trim();
    }
    private static int color(JSONObject o,String key)throws JSONException{
        String hex=label(o,key);
        if(!hex.matches("#[a-fA-F0-9]{6}"))throw new JSONException(key);
        return 0xff000000|Integer.parseInt(hex.substring(1),16);
    }
    private static float number(JSONObject o,String key,float def,float min,float max)throws JSONException{
        if(!o.has(key))return def;
        double n=o.getDouble(key);
        if(!(n>=min&&n<=max))throw new JSONException(key);
        return (float)n;
    }
    private static void fields(JSONObject o,String allowed)throws JSONException{
        Iterator<String> it=o.keys();
        while(it.hasNext()){
            String k=it.next();
            if(!Arrays.asList(allowed.split(" ")).contains(k))throw new JSONException("Неизвестная настройка "+k);
        }
    }
    public LibreRules(String source,String name,boolean draft)throws JSONException{
        title=name;
        requested[DRAFT]=draft;
        String[] lines=source.split("\n",3);
        if(lines.length<2||!lines[1].startsWith("// libre "))return;
        if(lines[1].length()>2048)throw new JSONException("Длинное описание разрешений");
        JSONObject o=new JSONObject(lines[1].substring(9));
        fields(o,"theme motion widget player menu profile feed screen tab chat animation layout");
        if(o.has("screen")){
            requested[SCREEN]=true;
            blocks=o.getJSONArray("screen");
            if(blocks.length()<1||blocks.length()>16)throw new JSONException("От 1 до 16 блоков");
            for(int i=0;i<blocks.length();i++){
                JSONObject block=blocks.getJSONObject(i);
                fields(block,"type title text");
                String type=block.getString("type");
                if(!type.matches("title|text|stats|events|track|controls|seek|tool|feed|settings|player"))throw new JSONException("Неизвестный блок "+type);
                if(block.has("title"))label(block,"title");
                if(block.optString("text").length()>320)throw new JSONException("Слишком длинный текст");
                if(type.equals("stats"))requested[STATS]=true;
                if(type.equals("events"))requested[EVENTS]=true;
                if(type.matches("settings|feed|player"))requested[NAVIGATE]=true;
                if(type.matches("track|controls|seek"))requested[PLAYBACK]=true;
            }
        }
        if(o.has("tab")){
            JSONObject t=o.getJSONObject("tab");fields(t,"title icon");
            tab=label(t,"title");icon=t.optString("icon","MUSIC");
            if(tab.length()>12||!icon.matches("MUSIC|COLORS|GIFT|POLL|GALLERY|CHECKLIST"))throw new JSONException("Проверь название и значок вкладки");
            requested[TAB]=true;
        }
        if(o.has("chat")){
            JSONObject c=o.getJSONObject("chat");fields(c,"incoming outgoing radius noTail");
            incoming=color(c,"incoming");outgoing=color(c,"outgoing");
            radius=(int)number(c,"radius",17,4,20);noTail=c.optBoolean("noTail",true);
            requested[CHAT]=true;
        }
        if(o.has("layout")){
            layout=label(o,"layout");
            if(!layout.matches("musicFirst|compact|classic"))throw new JSONException("Неизвестный макет");
            requested[LAYOUT]=true;
        }
        if(o.has("animation")){
            JSONObject m=o.getJSONObject("animation");fields(m,"scale y duration");
            scales=frames(m,"scale",.75f,1.1f,1);
            offsets=frames(m,"y",-48,48,0);
            duration=(int)number(m,"duration",320,100,800);
            requested[ANIMATION]=true;
        }
        for(int i=0;i<DRAFT;i++)requested[i]=o.has(KEYS[i]);
        if(requested[THEME]){
            JSONObject t=o.getJSONObject("theme");fields(t,"accent round");
            accent=color(t,"accent");round=number(t,"round",round,.1f,.5f);
        }
        if(requested[MOTION]){
            JSONObject m=o.getJSONObject("motion");fields(m,"press travel");
            press=number(m,"press",press,.90f,1f);travel=number(m,"travel",travel,0,2);
        }
        requested[WIDGET]=false; // Legacy manifest field, no longer exposed.
        if(requested[MENU])menu=label(o,"menu");
        if(requested[PLAYER]){
            JSONObject p=o.getJSONObject("player");fields(p,"accent cover");
            player=color(p,"accent");cover=number(p,"cover",1,.65f,1);
        }
        if(requested[PROFILE])profile=color(o,"profile");
        if(requested[FEED])formula=new Formula(o.getString("feed"));
    }
    public static final class Formula {
        private final String[] tokens;
        private final double[] literals;
        public Formula(String s)throws JSONException{
            tokens=s.trim().split("\\s+");
            if(tokens.length>48)throw new JSONException("Слишком длинная формула");
            literals=new double[tokens.length];
            int depth=0;
            for(int i=0;i<tokens.length;i++){
                String t=tokens[i];
                if(t.matches("[+*/-]|max|min")){
                    if(depth<2)throw new JSONException("Недостаточно значений в формуле");
                    depth--;
                }else{
                    if(t.matches("[0-9]{1,4}(\\.[0-9]{1,4})?"))literals[i]=Double.parseDouble(t);
                    else if(!t.matches("base|fresh|media|interest|rate|hours|length|affinity"))throw new JSONException("Неизвестный параметр формулы");
                    depth++;
                }
            }
            if(depth!=1)throw new JSONException("Формула должна вернуть одно число");
        }
        public double score(double base,double fresh,boolean media,double interest,double rate,double hours,int len,double affinity){
            double[] a=new double[tokens.length];int n=0;
            for(int i=0;i<tokens.length;i++){
                switch(tokens[i]){
                    case "base":a[n++]=base;break;
                    case "fresh":a[n++]=fresh;break;
                    case "media":a[n++]=media?1:0;break;
                    case "interest":a[n++]=interest;break;
                    case "rate":a[n++]=rate;break;
                    case "hours":a[n++]=hours;break;
                    case "length":a[n++]=len;break;
                    case "affinity":a[n++]=affinity;break;
                    case "+":n--;a[n-1]+=a[n];break;
                    case "-":n--;a[n-1]-=a[n];break;
                    case "*":n--;a[n-1]*=a[n];break;
                    case "/":n--;if(a[n]==0)return base;a[n-1]/=a[n];break;
                    case "min":n--;a[n-1]=Math.min(a[n-1],a[n]);break;
                    case "max":n--;a[n-1]=Math.max(a[n-1],a[n]);break;
                    default:a[n++]=literals[i];
                }
                if(!(Math.abs(a[n-1])<=1e12))return base;
            }
            return Math.max(.000001,Math.min(1e6,a[0]));
        }
    }
    public static String grant(String id,int cap){return id+"_allow_"+KEYS[cap];}
    public static boolean allowed(SharedPreferences p,String id,int cap){
        return id!=null && p.contains(id) && p.getBoolean(id+"_enabled",true) && p.getBoolean(grant(id,cap),false);
    }
    private static final class Snapshot{
        final int account;
        final long uid;
        final LibreRules[] rules=new LibreRules[KEYS.length];
        final ArrayList<LibreRules> list=new ArrayList<>();
        Snapshot(int a,long u){account=a;uid=u;}
    }
    private static volatile Snapshot snapshot=new Snapshot(-1,0);
    public static volatile int revision;
    public static void refresh(int account){
        if(account!=UserConfig.selectedAccount)return;
        long uid=UserConfig.getInstance(account).getClientUserId();
        Snapshot s=new Snapshot(account,uid);
        if(uid!=0){
            SharedPreferences p=LibrePlugin.prefs(account);
            for(String id:p.getString("active_order","").split(",")){
                if(!id.startsWith("module:")||!p.contains(id)||!p.getBoolean(id+"_enabled",true))continue;
                try{
                    LibreRules r=new LibrePlugin(p.getString(id,"")).rules;
                    r.id=id;
                    for(int i=0;i<KEYS.length;i++)if(r.requested[i]&&allowed(p,id,i))s.rules[i]=r;
                    if(allowed(p,id,MENU)||(allowed(p,id,SCREEN)&&allowed(p,id,EVENTS)))s.list.add(r);
                }catch(Exception | StackOverflowError ignored){}
            }
        }
        snapshot=s;revision++;
    }
    public static void changed(int account,SharedPreferences p,String id){
        ArrayList<String> ids=new ArrayList<>();
        for(String k:p.getString("active_order","").split(","))if(!k.equals(id)&&p.contains(k))ids.add(k);
        if(p.contains(id))ids.add(id);
        p.edit().putString("active_order",android.text.TextUtils.join(",",ids)).apply();
        refresh(account);
    }
    public static void count(int account,boolean chat){
        if(get(EVENTS)==null)return;
        SharedPreferences p=LibrePlugin.prefs(account);
        for(LibreRules r:list(account,EVENTS)){
            String k=r.id+(chat?"_chats":"_feed");
            p.edit().putLong(k,p.getLong(k,0)+1).apply();
        }
    }
    public static int bubbleRadius(){
        LibreRules r=get(CHAT);
        return r==null?SharedConfig.bubbleRadius:r.radius;
    }
    public static LibreRules get(int cap){
        Snapshot s=snapshot;
        if(s.account<0 || s.account!=UserConfig.selectedAccount || s.rules[cap]==null)return null;
        return s.uid==UserConfig.getInstance(s.account).getClientUserId()?s.rules[cap]:null;
    }
    public static List<LibreRules> list(int account,int cap){
        Snapshot s=snapshot;
        ArrayList<LibreRules> out=new ArrayList<>();
        if(s.account==account&&s.uid==UserConfig.getInstance(account).getClientUserId()){
            SharedPreferences p=LibrePlugin.prefs(account);
            for(LibreRules r:s.list)if(r.requested[cap]&&(cap!=EVENTS||allowed(p,r.id,SCREEN))&&allowed(p,r.id,cap)&&(cap==EVENTS||out.size()<6))out.add(r);
        }
        return out;
    }
}
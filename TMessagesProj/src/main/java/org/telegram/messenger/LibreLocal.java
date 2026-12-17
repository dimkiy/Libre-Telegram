package org.telegram.messenger;

import org.json.*;
import java.util.Locale;

/** Data-only tools. No scripting, Android access, I/O or callbacks. */
public final class LibreLocal {
    private static final String PREFIX="// local ";
    public static final String[] EXAMPLES={
        "{\"name\":\"Без лишних пробелов\",\"text\":\"В чате набери текст и выбери этот плагин для обработки черновика.\",\"transform\":\"clean\"}",
        "{\"name\":\"Счётчик\",\"text\":\"Значение · {n}\",\"menu\":\"Счётчик\",\"buttons\":[\"Плюс один\",\"Минус один\",\"Сбросить\"],\"actions\":[\"inc\",\"dec\",\"reset\"]}",
        "{\"name\":\"Свежие новости\",\"text\":\"Повышает приоритет свежих постов. Разреши сортировку и обнови ленту «Для вас».\",\"feed\":\"base fresh 3 * +\"}",
        "{\"name\":\"Северное сияние\",\"text\":\"Акцент интерфейса и плеера. После выдачи разрешений открой экраны заново.\",\"theme\":{\"accent\":\"#8074EF\",\"round\":0.42},\"player\":{\"accent\":\"#20BBA5\",\"cover\":0.87},\"profile\":\"#31BBBD\"}"
        ,"{\"api\":2,\"name\":\"Pulse · Libre 2.0\",\"tab\":{\"title\":\"Pulse\",\"icon\":\"MUSIC\"},\"screen\":[{\"type\":\"title\",\"text\":\"Мой день\"},{\"type\":\"track\",\"title\":\"Сейчас играет\"},{\"type\":\"seek\"},{\"type\":\"controls\"},{\"type\":\"stats\",\"title\":\"Музыка за всё время\"},{\"type\":\"events\",\"title\":\"Активность с момента установки\"},{\"type\":\"player\"},{\"type\":\"feed\"}],\"animation\":{\"duration\":360,\"scale\":[0.94,1.02,1],\"y\":[18,-2,0]},\"chat\":{\"incoming\":\"#8193D2\",\"outgoing\":\"#478CEC\",\"radius\":19,\"noTail\":true},\"layout\":\"musicFirst\",\"player\":{\"accent\":\"#31CFAE\",\"cover\":0.88},\"profile\":\"#788BFF\"}"
    };
    public static String normalize(String raw)throws JSONException{
        if(raw==null || raw.length()>16384)throw new JSONException("Максимум 16 384 символа");
        String s=raw.replace("\r\n","\n").replace('\r','\n').trim();
        if(s.startsWith("\uFEFF"))s=s.substring(1).trim();
        if(s.startsWith("\u0060\u0060\u0060")&&s.endsWith("\u0060\u0060\u0060")&&s.indexOf('\n')>=0&&s.indexOf('\n')<s.length()-3)
            s=s.substring(s.indexOf('\n')+1,s.length()-3).trim();
        if(!s.startsWith("{"))return s;
        try{
            JSONTokener parser=new JSONTokener(s);
            JSONObject obj=new JSONObject(parser);
            if(parser.nextClean()!=0)throw new JSONException("Лишний текст после JSON");
            if(obj.has("api") && obj.getInt("api")!=2)throw new JSONException("Ожидается API 2");
            obj.remove("api");
            JSONObject header=new JSONObject().put("api",1).put("name",obj.getString("name")).put("draft",obj.has("transform"));
            obj.remove("name");
            JSONObject rules=new JSONObject();
            for(String k:new String[]{"theme","profile","motion","feed","player","menu","screen","tab","chat","animation","layout"})
                if(obj.has(k))rules.put(k,obj.remove(k));
            return "// "+header+"\n// libre "+rules+"\n"+PREFIX+obj;
        }catch(StackOverflowError e){throw new JSONException("Слишком глубокая вложенность");}
    }
    private final String text, transform;
    private final JSONArray buttons, actions;
    public static LibreLocal parse(String source, boolean draft)throws JSONException{
        String[] lines=source.split("\n",3);
        if(lines.length!=3 || !lines[2].startsWith(PREFIX))return null;
        if(lines[2].contains("\n"))throw new JSONException("После локального описания нельзя добавлять код");
        return new LibreLocal(new JSONObject(lines[2].substring(PREFIX.length())),draft);
    }
    private LibreLocal(JSONObject o,boolean draft)throws JSONException{
        java.util.Iterator<String> keys=o.keys();
        while(keys.hasNext()){
            String k=keys.next();
            if(!k.matches("text|buttons|actions|transform"))throw new JSONException("Неизвестное поле "+k);
        }
        text=o.optString("text","Правила применяются после установки и выдачи разрешений.");
        transform=o.optString("transform","");
        if(text.length()>4096 || (draft?!transform.matches("clean|upper|lower|trim"):o.has("transform")))
            throw new JSONException("Проверь text и transform");
        buttons=o.has("buttons")?o.getJSONArray("buttons"):new JSONArray();
        actions=o.has("actions")?o.getJSONArray("actions"):new JSONArray();
        if(buttons.length()!=actions.length()||buttons.length()>8)throw new JSONException("Нужно по одному действию на кнопку, до восьми кнопок");
        for(int i=0;i<buttons.length();i++)
            if(!LibrePlugin.label(buttons.getString(i))||!actions.getString(i).matches("inc|dec|reset"))
                throw new JSONException("Проверь кнопку "+(i+1));
    }
    public JSONObject run(JSONObject args)throws JSONException{
        if("draft".equals(args.getString("event"))){
            String input=args.getString("input");
            switch(transform){
                case "clean": input=input.trim().replaceAll("[ \\t]+"," ");break;
                case "upper":input=input.toUpperCase(Locale.ROOT);break;
                case "lower":input=input.toLowerCase(Locale.ROOT);break;
                case "trim":input=input.trim();break;
                default:throw new JSONException("Черновики отключены");
            }
            if(input.length()>8192)throw new JSONException("Слишком длинный результат");
            return new JSONObject().put("text",input);
        }
        int n=args.getJSONObject("state").optInt("n",0);
        if("action".equals(args.getString("event"))){
            String op=actions.getString(args.getInt("action"));
            n=op.equals("reset")?0:(int)Math.max(-999999999L,Math.min(999999999L,(long)n+(op.equals("inc")?1:-1)));
        }
        return new JSONObject().put("text",text.replace("{n}",Integer.toString(n))).put("buttons",buttons).put("state",new JSONObject().put("n",n));
    }
}

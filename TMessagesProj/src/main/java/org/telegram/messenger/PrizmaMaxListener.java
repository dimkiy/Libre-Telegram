package org.telegram.messenger;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.LinkedHashSet;

public class PrizmaMaxListener extends NotificationListenerService {
    private static final LinkedHashSet<String> recent = new LinkedHashSet<>();
    private static volatile boolean connected;
    private static long warnedAt;
    private static android.content.SharedPreferences settings(){
        return ApplicationLoader.applicationContext.getSharedPreferences("libre_max_local",0);
    }
    static long epoch(){return settings().getLong("since",0);}
    public static long owner(){return settings().getLong("uid",0);}
    public static String status(){
        return settings().getString("last","Ещё нет результата");
    }
    public static boolean connected(){return connected;}
    public static void bind(long uid){
        settings().edit().clear().putLong("uid",uid).putString("host",PrizmaCloud.host())
            .putString("bot",PrizmaCloud.bot()).putLong("since",System.currentTimeMillis()).apply();
        synchronized(recent){recent.clear();}
    }
    public static boolean valid(int account){
        return owner()!=0 && UserConfig.getInstance(account).getClientUserId()==owner()
            && PrizmaCloud.configured() && PrizmaCloud.host().startsWith("https://") && PrizmaCloud.host().equals(settings().getString("host",""))
            && PrizmaCloud.bot().equals(settings().getString("bot",""));
    }
    private static int recipient(){
        for(int i=0;i<UserConfig.MAX_ACCOUNT_COUNT;i++)if(valid(i))return i;
        return -1;
    }
    @Override public void onListenerConnected(){connected=true;}
    @Override public void onListenerDisconnected(){
        connected=false;
        if(owner()!=0 && accessGranted(this))rebind(this);
    }
    @Override public void onDestroy(){connected=false;super.onDestroy();}

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            ApplicationLoader.postInitApplication();
        } catch (Throwable ignore) {
        }
    }

    public static boolean accessGranted(Context ctx) {
        try {
            ComponentName service=new ComponentName(ctx,PrizmaMaxListener.class);
            if(Build.VERSION.SDK_INT>=27)return ctx.getSystemService(android.app.NotificationManager.class).isNotificationListenerAccessGranted(service);
            String list=android.provider.Settings.Secure.getString(ctx.getContentResolver(),"enabled_notification_listeners");
            if(list!=null)for(String entry:list.split(":"))if(service.equals(ComponentName.unflattenFromString(entry)))return true;
            return false;
        } catch (Throwable e) {
            return false;
        }
    }

    public static void rebind(Context ctx) {
        if (Build.VERSION.SDK_INT >= 24) {
            try {
                requestRebind(new ComponentName(ctx, PrizmaMaxListener.class));
            } catch (Throwable ignore) {
            }
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || !"ru.oneme.app".equals(sbn.getPackageName()) || owner()==0 || recipient()<0) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 || (n.flags & Notification.FLAG_ONGOING_EVENT) != 0) return;
            Bundle ex = n.extras;
            if (ex == null) return;
            String title = str(ex.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE));
            if (title.isEmpty()) title = str(ex.getCharSequence(Notification.EXTRA_TITLE));
            long since=settings().getLong("since",0);
            if(sbn.getPostTime()<since)return;
            boolean found=false;

            Parcelable[] msgs = ex.getParcelableArray(Notification.EXTRA_MESSAGES);
            if (msgs != null && msgs.length > 0) {

                for (Parcelable p : msgs) {
                    if (!(p instanceof Bundle)) continue;
                    Bundle b = (Bundle) p;
                    long time = b.getLong("time", 0);
                    if (time>0 && time<since) {found=true;continue;}
                    String text = str(b.getCharSequence("text"));
                    String sender = str(b.getCharSequence("sender"));
                    if (sender.isEmpty() && Build.VERSION.SDK_INT >= 28) {
                        Object person = b.get("sender_person");
                        if (person instanceof android.app.Person && ((android.app.Person) person).getName() != null) {
                            sender = ((android.app.Person) person).getName().toString();
                        }
                    }
                    if(text.isEmpty())continue;
                    found=true;
                    forward(title, sender.isEmpty() ? title : sender, text, time>0?time:sbn.getPostTime());
                }
            }
            if(!found){
                String text = str(ex.getCharSequence(Notification.EXTRA_BIG_TEXT));
                if (text.isEmpty()) text = str(ex.getCharSequence(Notification.EXTRA_TEXT));
                if(text.isEmpty()){
                    CharSequence[] lines=ex.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
                    if(lines!=null&&lines.length>0)text=str(lines[lines.length-1]);
                }
                if(text.isEmpty())record("MAX не передал текст уведомления");
                else forward(title,title,text,sbn.getPostTime());
            }
        } catch (Throwable e) {
            FileLog.e(e);
        }
    }

    private static String str(CharSequence cs) {
        return cs == null ? "" : cs.toString().trim();
    }

    private static void record(String message){
        settings().edit().putString("last",android.text.format.DateFormat.format("HH:mm",System.currentTimeMillis())+" · "+message).apply();
    }
    public static String explain(int code){
        switch(code){
            case 200:return "Бот отправил сообщение";
            case 409:return "Откройте бота, разблокируйте и нажмите Старт";
            case 401:case 403:return "Повторите вход в Libre Cloud";
            case 404:return "Сервер не поддерживает пересылку MAX";
            case 429:return "Превышен лимит, повторите через минуту";
            case 502:return "Сервер не смог отправить сообщение через Telegram";
            default:return code<=0?"Проверьте сеть, прокси и вход в Libre Cloud":"Ошибка сервера "+code;
        }
    }
    public static void test(int account){
        if(!valid(account))return;
        send(account,"Проверка Libre","","Тест доставки уведомлений MAX",null,true);
    }
    private static void send(int account,String chat,String from,String text,String id,boolean test){
        long epoch=settings().getLong("since",0);
        JSONObject body=new JSONObject();
        try{body.put("chat",chat).put("from",from).put("text",text);}
        catch(Exception e){return;}
        AndroidUtilities.runOnUIThread(()->{
            if(!valid(account)||settings().getLong("since",0)!=epoch)return;
            record("Отправка…");
            PrizmaCloud.call(account,"POST","/v1/max/forward",body,r->{
                if(!valid(account)||settings().getLong("since",0)!=epoch)return;
                int code=r==null?-1:r.code;
                if(code==200){
                    try{if(!new JSONObject(r.body).optBoolean("ok"))code=502;}catch(Exception ex){code=502;}
                }
                if(code!=200 && id!=null)synchronized(recent){recent.remove(id);}
                String result=explain(code);
                record(result);
                if(test || code!=200 && System.currentTimeMillis()-warnedAt>60000){
                    warnedAt=System.currentTimeMillis();
                    Toast.makeText(ApplicationLoader.applicationContext,"MAX · "+result,Toast.LENGTH_LONG).show();
                }
            });
        });
    }
    private void forward(String chat,String from,String text,long time){
        int account=recipient();
        if(account<0 || text.isEmpty())return;
        String id;
        try{
            byte[] raw=new org.json.JSONArray().put(chat).put(from).put(text).put(time).toString().getBytes("UTF-8");
            id=android.util.Base64.encodeToString(java.security.MessageDigest.getInstance("SHA-256").digest(raw),android.util.Base64.NO_WRAP);
        }catch(Exception e){return;}
        synchronized(recent){
            if(!recent.add(id))return;
            if(recent.size()>300)recent.remove(recent.iterator().next());
        }
        send(account,chat,from,text,id,false);
    }
}

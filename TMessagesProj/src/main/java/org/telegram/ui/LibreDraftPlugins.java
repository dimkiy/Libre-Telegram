package org.telegram.ui;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.text.TextUtils;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.Map;
import org.telegram.messenger.LibrePlugin;
import org.telegram.ui.Components.ChatActivityEnterView;

final class LibreDraftPlugins {
    static boolean available(int account){return !keys(LibrePlugin.prefs(account)).isEmpty();}
    private static ArrayList<String> keys(SharedPreferences p){
        ArrayList<String> out=new ArrayList<>();
        for(Map.Entry<String,?> e:p.getAll().entrySet()){
            String key=e.getKey();
            if(!key.startsWith("module:") || key.contains("_") || !org.telegram.messenger.LibreRules.allowed(p,key,7))continue;
            try{if(new LibrePlugin((String)e.getValue()).draft)out.add(key);}catch(Exception ignored){}
        }
        return out;
    }
    static void open(Activity a,int account,ChatActivityEnterView field){
        SharedPreferences prefs=LibrePlugin.prefs(account);
        ArrayList<String> ids=keys(prefs);
        ArrayList<LibrePlugin> plugins=new ArrayList<>();
        ArrayList<String> names=new ArrayList<>();
        try {
            for(String id:ids){
                LibrePlugin m=new LibrePlugin(prefs.getString(id,""));
                plugins.add(m);
                names.add(m.name);
            }
        }catch(Exception e){return;}
        if(TextUtils.isEmpty(field.getFieldText())||ids.isEmpty()){
            Toast.makeText(a,ids.isEmpty()?"Нет активных плагинов":"Сначала набери текст",Toast.LENGTH_SHORT).show();
            return;
        }
        String before=field.getFieldText().toString();
        new AlertDialog.Builder(a).setTitle("Передать текст черновика плагину?")
            .setItems(names.toArray(new String[0]),(dialog,index)->{
                LibrePlugin plugin=plugins.get(index);
                String key=ids.get(index);
                plugin.execute(prefs,key,"draft",-1,before,null,(result,error)->{
                    if(a.isFinishing()||a.isDestroyed()||!field.isShown())return;
                    if(error!=null){Toast.makeText(a,error,Toast.LENGTH_LONG).show();return;}
                    String text=result.optString("text","");
                    if(text.trim().isEmpty()||text.equals(before)){
                        Toast.makeText(a,"Нет изменений",Toast.LENGTH_SHORT).show();return;
                    }
                    new AlertDialog.Builder(a).setTitle("Заменить черновик без форматирования?")
                        .setMessage(text).setNegativeButton("Отмена",null).setPositiveButton("Заменить",(d,w)->{
                            if(field.isShown() && TextUtils.equals(field.getFieldText(),before)
                                && prefs.contains(key) && org.telegram.messenger.LibreRules.allowed(prefs,key,7))field.setFieldText(text);
                            else Toast.makeText(a,"Черновик изменился",Toast.LENGTH_SHORT).show();
                        }).show();
                });
            }).setNegativeButton("Отмена",null).show();
    }
}

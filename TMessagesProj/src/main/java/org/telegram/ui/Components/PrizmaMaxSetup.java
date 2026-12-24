package org.telegram.ui.Components;

import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import android.widget.Toast;

import org.telegram.messenger.PrizmaCloud;
import org.telegram.messenger.PrizmaMaxListener;
import org.telegram.messenger.browser.Browser;
import org.telegram.ui.ActionBar.AlertDialog;

public final class PrizmaMaxSetup {
    private PrizmaMaxSetup() {}

    public static void start(Context ctx){
        if(ctx==null)return;
        int account=org.telegram.messenger.UserConfig.selectedAccount;
        org.telegram.messenger.UserConfig config=org.telegram.messenger.UserConfig.getInstance(account);
        long uid=config.getClientUserId();
        String user=org.telegram.messenger.UserObject.getUserName(config.getCurrentUser());
        boolean on=PrizmaMaxListener.valid(account);
        boolean access=PrizmaMaxListener.accessGranted(ctx);
        String status=on?"Включено для "+user+" · "+uid:PrizmaMaxListener.owner()==0?"Выключено":"Привязка к другому аккаунту или серверу";
        String details=status+"\nДоступ Android · "+(access?"разрешён":"не выдан")
            +"\nСлужба · "+(PrizmaMaxListener.connected()?"подключена":"не подключена")
            +(on?"\n"+PrizmaMaxListener.status():"")
            +"\n\n1. Включите уведомления MAX с текстом.\n2. Разрешите Libre доступ к уведомлениям Android.\n3. Откройте @"+PrizmaCloud.bot()+" и нажмите «Старт».\n4. Привяжите аккаунт и отправьте тест. Тест проверяет только сервер и бота.";
        if(access&&on&&!PrizmaMaxListener.connected())PrizmaMaxListener.rebind(ctx);
        java.util.ArrayList<String> items=new java.util.ArrayList<>();
        java.util.ArrayList<Runnable> actions=new java.util.ArrayList<>();
        items.add("Доступ к уведомлениям Android");
        actions.add(()->{
            try{ctx.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}
            catch(Exception e){Toast.makeText(ctx,"Откройте доступ к уведомлениям в настройках Android",Toast.LENGTH_LONG).show();}
        });
        if(PrizmaCloud.configured() && PrizmaCloud.host().startsWith("https://") && uid!=0){
            items.add("Открыть @"+PrizmaCloud.bot());
            actions.add(()->openBot(ctx));
            if(!on){
                items.add("Привязать "+user);
                actions.add(()->new AlertDialog.Builder(ctx).setTitle("Включить пересылку?")
                    .setMessage("Название чата, отправитель и текст новых уведомлений MAX будут переданы через "+PrizmaCloud.host()+" боту @"+PrizmaCloud.bot()+" в аккаунт "+user+" ("+uid+"). Это касается и личных сообщений. Получатель останется тем же при смене аккаунта. Прежняя привязка будет заменена.")
                    .setPositiveButton("Включить",(d,w)->{
                        if(config.getClientUserId()!=uid)return;
                        PrizmaMaxListener.bind(uid);
                        if(access&&!PrizmaMaxListener.connected())PrizmaMaxListener.rebind(ctx);
                        start(ctx);
                    }).setNegativeButton("Отмена",null).show());
            }else{
                items.add("Отправить тест боту");
                actions.add(()->PrizmaMaxListener.test(account));
            }
        }else details+="\nСначала настройте HTTPS-сервер Libre и войдите в аккаунт.";
        if(PrizmaMaxListener.owner()!=0){
            items.add("Отключить пересылку");
            actions.add(()->{PrizmaMaxListener.bind(0);start(ctx);});
        }
        items.add("Обновить статус");
        actions.add(()->start(ctx));
        new AlertDialog.Builder(ctx).setTitle("MAX → Telegram").setMessage(details)
            .setItems(items.toArray(new String[0]),(d,i)->actions.get(i).run())
            .setNegativeButton("Закрыть",null).show();
    }

    private static void openBot(Context ctx) {
        Browser.openUrl(ctx, "https://t.me/" + PrizmaCloud.bot() + "?start=max");
    }
}

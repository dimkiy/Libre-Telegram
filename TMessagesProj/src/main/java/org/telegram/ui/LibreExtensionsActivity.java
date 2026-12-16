package org.telegram.ui;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.widget.*;
import org.json.*;
import org.telegram.messenger.LibreScript;
import org.telegram.messenger.LibrePlugin;
import org.telegram.messenger.LibreRules;
import org.telegram.messenger.PrizmaCloud;
import org.telegram.messenger.UserConfig;
import org.telegram.ui.ActionBar.BaseFragment;
import org.telegram.ui.ActionBar.Theme;
import org.telegram.ui.Components.PrizmaGlassBar;
import org.telegram.ui.Components.PrizmaGlassFrame;
import org.telegram.ui.Components.PrizmaMotion;
import static org.telegram.messenger.AndroidUtilities.dp;

public final class LibreExtensionsActivity extends BaseFragment {
    private Context ctx;
    private LinearLayout body;
    private ScrollView scroll;
    private SharedPreferences store, plugins;
    private boolean javascript;
    private static final int IMPORT_MODULE=18174, EXPORT_MODULE=18175;
    private String exportCode;
    @Override public void onActivityResultFragment(int request,int result,Intent data){
        super.onActivityResultFragment(request,result,data);
        if((request!=IMPORT_MODULE && request!=EXPORT_MODULE) || result!=android.app.Activity.RESULT_OK ||
                data==null || data.getData()==null || !"content".equals(data.getData().getScheme()))return;
        android.net.Uri uri=data.getData();
        String code=exportCode;
        exportCode=null;
        android.content.ContentResolver resolver=ctx.getContentResolver();
        int ticket=page;
        org.telegram.messenger.Utilities.globalQueue.postRunnable(()->{
            try{
                if(request==EXPORT_MODULE){
                    if(code==null)return;
                    try(java.io.OutputStream out=resolver.openOutputStream(uri,"wt")){
                        out.write(code.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    }
                    fileResult(ticket,null,"Файл сохранён");
                } else {
                    java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
                    try(java.io.InputStream input=resolver.openInputStream(uri)){
                        byte[] chunk=new byte[4096];
                        int n;
                        while((n=input.read(chunk))>0){
                            if(bytes.size()+n>65536)throw new java.io.IOException();
                            bytes.write(chunk,0,n);
                        }
                    }
                    String src=bytes.toString("UTF-8");
                    new LibrePlugin(src);
                    fileResult(ticket,src,null);
                }
            }catch(Exception | StackOverflowError e){fileResult(ticket,null,"Проверь доступ к файлу и формат Libre JS");}
        });
    }
    private void fileResult(int ticket,String code,String message){
        org.telegram.messenger.AndroidUtilities.runOnUIThread(()->{
            if(ticket!=page||getParentActivity()==null)return;
            if(code!=null)edit(code);
            else Toast.makeText(ctx,message,Toast.LENGTH_SHORT).show();
        });
    }
    private void filePicker(String code){
        exportCode=code;
        Intent intent=new Intent(code==null?Intent.ACTION_OPEN_DOCUMENT:Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType(code==null?"*/*":"text/javascript");
        if(code!=null)intent.putExtra(Intent.EXTRA_TITLE,"plugin.libre.js");
        try{startActivityForResult(intent,code==null?IMPORT_MODULE:EXPORT_MODULE);}
        catch(android.content.ActivityNotFoundException e){Toast.makeText(ctx,"Нет приложения для выбора файла",Toast.LENGTH_SHORT).show();}
    }
    private int ink, muted, paper, blue, page;
    private EditText editor;
    private String original;
    private void offerDraft(String code){
        new android.app.AlertDialog.Builder(ctx).setTitle("Сохранить изменения?")
            .setMessage("Сохранение заменит предыдущий черновик этого формата на устройстве.")
            .setNegativeButton("Продолжить правку",null)
            .setNeutralButton("Выйти без сохранения",(d,i)->home())
            .setPositiveButton("Сохранить",(d,i)->saveDraft(code)).show();
    }
    private void saveDraft(String code){
        if(code.startsWith("// ") || javascript){
            plugins.edit().putString("draft",code).apply();
        }else{
            if(code.length()>2048){editor.setError("Максимум 2048 символов");return;}
            draft=code;
            store.edit().putString("draft",code).apply();
        }
        home();
    }
    private TextView note;
    private boolean busy;
    private String draft;

    @Override public View createView(Context c) {
        ctx=c;
        actionBar.setAddToContainer(false);
        plugins=LibrePlugin.prefs(currentAccount);
        store=c.getSharedPreferences("libre_modules_"+UserConfig.getInstance(currentAccount).getClientUserId(),0);
        ink=getThemedColor(Theme.key_windowBackgroundWhiteBlackText);
        muted=getThemedColor(Theme.key_windowBackgroundWhiteGrayText);
        paper=getThemedColor(Theme.key_windowBackgroundWhite);
        blue=getThemedColor(Theme.key_windowBackgroundWhiteBlueText);
        PrizmaGlassFrame frame=new PrizmaGlassFrame(c);
        int bg=getThemedColor(Theme.key_windowBackgroundGray);
        frame.setBaseColor(bg);
        frame.setBackgroundColor(bg);
        scroll=new ScrollView(c);
        scroll.setOverScrollMode(View.OVER_SCROLL_NEVER);
        body=new LinearLayout(c);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16),PrizmaGlassBar.height()+dp(10),dp(16),dp(116));
        scroll.addView(body);
        frame.addView(scroll,new FrameLayout.LayoutParams(-1,-1));
        new PrizmaGlassBar(c,frame,"Сообщество",this::back).follow(scroll);
        draft=store.getString("draft",null);
        home();
        if(launchKey!=null && (LibreRules.allowed(plugins,launchKey,LibreRules.MENU)||LibreRules.allowed(plugins,launchKey,LibreRules.WIDGET))){
            try{plugin(new LibrePlugin(plugins.getString(launchKey,"")),launchKey);}catch(JSONException ignored){}
            launchKey=null;
        }
        return fragmentView=frame;
    }

    private void clear(){
        atHome=false;
        ++page;
        busy=false;
        body.removeAllViews();
        scroll.scrollTo(0,0);
    }
    private TextView label(String text, int size, int color){
        TextView t=new TextView(ctx);
        t.setText(text);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setPadding(dp(14),dp(12),dp(14),dp(12));
        body.addView(t,new LinearLayout.LayoutParams(-1,-2));
        return t;
    }
    private TextView button(String name,Runnable action){
        TextView v=label(name,16,ink);
        GradientDrawable bg=new GradientDrawable();
        bg.setCornerRadius(dp(17));
        bg.setColor(paper);
        v.setBackground(bg);
        v.setMinHeight(dp(50));
        v.setGravity(android.view.Gravity.CENTER_VERTICAL);
        ((LinearLayout.LayoutParams)v.getLayoutParams()).bottomMargin=dp(5);
        v.setOnClickListener(x->action.run());
        PrizmaMotion.pressable(v);
        PrizmaMotion.appear(v,Math.min(4,body.getChildCount()-1),8);
        return v;
    }
    private boolean atHome;
    private void back(){
        if(atHome) finishFragment();
        else {
            if(editor!=null && editor.getParent()!=null){
                String code=editor.getText().toString();
                if(!code.equals(original)){offerDraft(code);return;}
                org.telegram.messenger.AndroidUtilities.hideKeyboard(editor);
            }
            home();
        }
    }
    @Override public boolean onBackPressed(boolean invoked){
        if(atHome) return super.onBackPressed(invoked);
        if(invoked) back();
        return false;
    }
    private void home(){
        clear();
        atHome=true;
        TextView add=button("＋   Вставить код",()->edit(""));
        add.setTypeface(Typeface.DEFAULT_BOLD);
        add.setTextColor(android.graphics.Color.WHITE);
        add.setGravity(android.view.Gravity.CENTER);
        GradientDrawable gradient=new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0xff2358c8,0xff6541c1});
        gradient.setCornerRadius(dp(18));
        add.setBackground(gradient);
        button("Каталог плагинов   ›",()->catalog("GET",null));
        if(plugins.contains("draft") || store.contains("draft"))
            button("Мои черновики",()->{
                java.util.ArrayList<String> names=new java.util.ArrayList<>();
                java.util.ArrayList<String> sources=new java.util.ArrayList<>();
                for(SharedPreferences prefs:new SharedPreferences[]{plugins,store})if(prefs.contains("draft")){
                    names.add(prefs==plugins?"JavaScript":"Libre Script");
                    sources.add(prefs.getString("draft",""));
                }
                new android.app.AlertDialog.Builder(ctx).setItems(names.toArray(new String[0]),(d,i)->edit(sources.get(i))).show();
            });
        if(!plugins.getAll().isEmpty())button("Отключить все плагины",()->confirm("Отключить плагины?","Локальные данные сохранятся. Все разрешения будут отозваны.",()->{
            SharedPreferences.Editor e=plugins.edit();
            for(String id:plugins.getAll().keySet())if(id.startsWith("module:")&&!id.contains("_")){
                e.putBoolean(id+"_enabled",false);
                for(int cap=0;cap<8;cap++)e.remove(LibreRules.grant(id,cap));
            }
            e.apply();LibreRules.refresh(currentAccount);home();
        }));
        label("Установленные",15,blue);
        int count=0;
        for(String key:plugins.getAll().keySet()) if(key.startsWith("module:") && !key.contains("_")){
            try{
                LibrePlugin plugin=new LibrePlugin(plugins.getString(key,""));
                button(plugin.name+(plugins.getBoolean(key+"_enabled",true)?"":" · выключен"),()->plugin(plugin,key));
                count++;
            }catch(JSONException ignored){}
        }
        for(String key:store.getAll().keySet()) if(key.startsWith("src_")){
            try {
                LibreScript program=new LibreScript(store.getString(key,""));
                button(program.title,()->show(program,key));
                count++;
            } catch(IllegalArgumentException ignored){}
        }
        if(count==0)label("Пока пусто. Выбери плагин в каталоге или вставь код из чата.",15,muted);
    }
    private static final String AI_PROMPT="Напиши плагин Libre для Android. Моя задача — [опиши задачу]. Верни только JavaScript без Markdown. Первая строка строго // {\"api\":1,\"name\":\"Название\",\"draft\":false,\"options\":[]}. Дальше синхронная функция run({event,action,input,settings,state}), возвращающая объект {text,buttons,state}. event — open, action или draft. action — индекс кнопки с нуля или -1. До 8 коротких кнопок, до 8 настроек-переключателей (по умолчанию true). state — JSON-объект до 4096 символов. Для обработки черновика укажи draft:true, при event draft обработай input и верни {text}. Нет сети, DOM, Android API и библиотек. До 16384 символов кода. Необязательная вторая строка с правами, оставь только нужные поля из примера. round 0.1–0.5, press 0.9–1, travel 0–2, cover 0.65–1. feed — обратная польская запись до 48 элементов, base fresh media interest rate hours length affinity, числа, + - * / min max. state.widget — подпись виджета. Пример:\n"+LibrePlugin.DEMO;
    private void tools(){
        new android.app.AlertDialog.Builder(ctx).setTitle("Создание плагина")
            .setItems(new String[]{"Скопировать запрос для ИИ","Импортировать .libre.js","Пример обработки текста","Пример со всеми правами"},(d,i)->{
                if(i==0){
                    android.content.ClipboardManager clip=(android.content.ClipboardManager)ctx.getSystemService(Context.CLIPBOARD_SERVICE);
                    clip.setPrimaryClip(android.content.ClipData.newPlainText("Libre",AI_PROMPT));
                    Toast.makeText(ctx,"Запрос скопирован. Добавь свою задачу в чате с ИИ.",Toast.LENGTH_LONG).show();
                }else if(i==1)filePicker(null);
                else edit(i==2?LibrePlugin.EXAMPLE:LibrePlugin.DEMO);
            }).show();
    }
    private void edit(String src){
        clear();
        javascript=!src.startsWith("libre 1");
        editor=new EditText(ctx);
        editor.setTypeface(Typeface.MONOSPACE);
        editor.setTextSize(14);
        editor.setTextColor(ink);
        editor.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE | android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        editor.setHint("Вставь сюда код плагина, в том числе из ответа ИИ");
        editor.setHintTextColor(muted);
        editor.setMinLines(7);
        editor.setGravity(android.view.Gravity.TOP);
        editor.setPadding(dp(14),dp(16),dp(14),dp(16));
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(paper);
        bg.setCornerRadius(dp(16));
        editor.setBackground(bg);
        editor.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(16384)});
        original=src;
        editor.setText(src);
        editor.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        body.addView(editor);
        button("Продолжить   ›",()->{
            String code=editor.getText().toString().replace("\r\n","\n").trim();
            if(code.startsWith("\uFEFF"))code=code.substring(1).trim();
            if(code.startsWith("\u0060\u0060\u0060")&&code.endsWith("\u0060\u0060\u0060")&&code.indexOf('\n')>=0)
                code=code.substring(code.indexOf('\n')+1,code.length()-3).trim();
            if(code.isEmpty()){editor.setError("Вставь код");return;}
            if(code.startsWith("// ")){
                try{
                    LibrePlugin module=new LibrePlugin(code);
                    org.telegram.messenger.AndroidUtilities.hideKeyboard(editor);
                    plugin(module,null);
                }catch(JSONException e){editor.setError("Проверь заголовок плагина");}
                return;
            }
            draft=code;
            try {
                LibreScript p=new LibreScript(draft);
                org.telegram.messenger.AndroidUtilities.hideKeyboard(editor);
                show(p,null);
            } catch(IllegalArgumentException e) {editor.setError(e.getMessage());}
        }).setTextColor(blue);
        button("Сохранить черновик",()->saveDraft(editor.getText().toString()));
        button("Запрос для ИИ, пример и импорт",()->{
            if(!editor.getText().toString().equals(original))
                confirm("Сохранить код перед переходом?","Текущий код будет сохранён в черновиках.",()->{saveDraft(editor.getText().toString());tools();});
            else tools();
        });
    }
    private void confirm(String title,String message,Runnable yes){
        new android.app.AlertDialog.Builder(ctx).setTitle(title).setMessage(message)
            .setNegativeButton("Отмена",null).setPositiveButton("Продолжить",(d,i)->yes.run()).show();
    }
    private void show(LibreScript p,String key){
        clear();
        label(key==null?"Предпросмотр · данные не сохраняются":"Установлено на этом устройстве",14,blue);
        label(p.title,23,ink).setTypeface(Typeface.DEFAULT_BOLD);
        int[] n={key==null?0:store.getInt("value_"+key,0)};
        java.util.ArrayList<Runnable> updates=new java.util.ArrayList<>();
        for(LibreScript.Op op:p.ops){
            switch(op.kind){
                case "text":{
                    TextView v=label("",18,ink);
                    v.setClickable(false);
                    updates.add(()->v.setText(op.label.replace("{n}",Integer.toString(n[0]))));
                    break;
                }
                case "clock":{
                    TextClock clock=new TextClock(ctx);
                    clock.setTextSize(32); clock.setTextColor(ink);
                    clock.setPadding(dp(14),0,0,0);
                    body.addView(clock);
                    break;
                }
                case "bar":{
                    ProgressBar bar=new ProgressBar(ctx,null,android.R.attr.progressBarStyleHorizontal);
                    bar.setMax(op.arg);
                    bar.setProgressTintList(android.content.res.ColorStateList.valueOf(p.color));
                    body.addView(bar,new LinearLayout.LayoutParams(-1,dp(32)));
                    updates.add(()->{
                        if(android.os.Build.VERSION.SDK_INT>=24) bar.setProgress(Math.max(0,n[0]),PrizmaMotion.lively());
                        else bar.setProgress(Math.max(0,n[0]));
                    });
                    break;
                }
                default: button(op.label,()->{
                    n[0]=op.run(n[0]);
                    if(key!=null) store.edit().putInt("value_"+key,n[0]).apply();
                    for(Runnable r:updates) r.run();
                });
            }
        }
        for(Runnable r:updates) r.run();
        label("Управление Libre",15,blue);
        if(key==null) button("Установить",()->{
            for(java.util.Map.Entry<String,?> e:store.getAll().entrySet())
                if(e.getKey().startsWith("src_") && p.source.equals(e.getValue())){show(p,e.getKey());return;}
            String id="src_"+java.util.UUID.randomUUID();
            store.edit().putString(id,p.source).apply();
            show(p,id);
        }).setTextColor(blue);
        button("Исходный код и редактор",()->edit(p.source));
        button("Поделиться кодом",()->ctx.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND)
                .setType("text/plain").putExtra(Intent.EXTRA_TEXT,p.source),"Отправить код")));
        button("Опубликовать в каталоге",()->confirm("Публичный исходный код",
            "Код будет виден всем и заменит твою предыдущую публикацию. Сервер сохранит связь с аккаунтом. Удали секреты и личные данные перед отправкой.",()->catalog("PUT",p.source)));
        if(key!=null) button("Удалить с устройства",()->confirm("Удалить расширение?","Локальный счётчик будет удалён.",()->{
            store.edit().remove(key).remove("value_"+key).apply(); home();
        }));
        button("К расширениям",this::home);
    }
    private String launchKey;
    public static LibreExtensionsActivity forModule(String id){
        LibreExtensionsActivity screen=new LibreExtensionsActivity();
        screen.launchKey=id;
        return screen;
    }
    private void install(LibrePlugin module,String old){permissions(module,null,old);}
    private void permissions(LibrePlugin module,String key,String old){
        String id=key==null?"module:"+java.util.UUID.randomUUID():key;
        java.util.ArrayList<Integer> caps=new java.util.ArrayList<>();
        java.util.ArrayList<String> labels=new java.util.ArrayList<>();
        for(int i=0;i<8;i++)if(module.rules.requested[i]){
            caps.add(i);
            labels.add(LibreRules.NAMES[i]+(i==2?" · "+module.rules.widget:i==4?" · "+module.rules.menu:""));
        }
        boolean[] checked=new boolean[caps.size()];
        for(int i=0;i<checked.length;i++)checked[i]=plugins.getBoolean(LibreRules.grant(id,caps.get(i)),false);
        Runnable save=()->{
            SharedPreferences.Editor changes=plugins.edit();
            if(old!=null)for(String k:plugins.getAll().keySet())if(k.equals(old)||k.startsWith(old+"_"))changes.remove(k);
            for(int i=0;i<checked.length;i++)changes.putBoolean(LibreRules.grant(id,caps.get(i)),checked[i]);
            changes.putString(id,module.source).apply();
            LibreRules.changed(currentAccount,plugins,id);
            plugin(module,id);
            if(checked.length>0)Toast.makeText(ctx,"Открой нужный экран заново для применения изменений",Toast.LENGTH_SHORT).show();
        };
        if(caps.isEmpty()){save.run();return;}
        new android.app.AlertDialog.Builder(ctx).setTitle("Разрешить по выбору")
            .setMultiChoiceItems(labels.toArray(new String[0]),checked,(d,i,value)->checked[i]=value)
            .setPositiveButton(key==null?"Установить":"Сохранить",(d,i)->save.run()).setNegativeButton("Отмена",null).show();
    }
    private void testDraft(LibrePlugin module,String key){
        clear();
        int ticket=page;
        label("Проверка обработки текста",20,ink);
        label("Тестовый текст не отправляется в чат и не сохраняется в истории.",14,muted);
        EditText sample=new EditText(ctx);
        sample.setTextColor(ink);
        sample.setText("Libre    пример   текста  ");
        sample.setMinLines(3);
        sample.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        sample.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(8192)});
        body.addView(sample);
        TextView result=label("",16,ink);
        result.setTextIsSelectable(true);
        button("Обработать",()->{
            if(busy)return;
            busy=true;
            result.setText("Выполняется…");
            org.telegram.messenger.AndroidUtilities.hideKeyboard(sample);
            module.execute(plugins,key,"draft",-1,sample.getText().toString(),null,(out,error)->{
                if(page!=ticket||getParentActivity()==null)return;
                busy=false;
                result.setText(error!=null?error:out.optString("text",""));
                PrizmaMotion.appear(result,0,6);
            });
        });
        button("Вернуться к плагину",()->plugin(module,key));
    }
    private void plugin(LibrePlugin module,String key){
        clear();
        label(module.name,23,ink).setTypeface(Typeface.DEFAULT_BOLD);
        label(module.draft?"Доступ к тексту только при вызове из чата с подтверждением":"Без доступа к чатам и сети",14,muted);
        boolean enabled=key==null || plugins.getBoolean(key+"_enabled",true);
        int requested=0,granted=0;
        for(int i=0;i<8;i++)if(module.rules.requested[i]){
            requested++;
            if(key!=null && plugins.getBoolean(LibreRules.grant(key,i),false))granted++;
        }
        if(requested>0 && key==null){
            java.util.ArrayList<String> rights=new java.util.ArrayList<>();
            for(int cap=0;cap<8;cap++)if(module.rules.requested[cap])rights.add(LibreRules.NAMES[cap]);
            label("Запрашивает · "+android.text.TextUtils.join(", ",rights),14,muted);
        }
        if(requested>0 && key!=null)button("Разрешения   "+granted+" из "+requested+"   ›",()->permissions(module,key,null));
        if(enabled){
            if(module.draft && (key==null||LibreRules.allowed(plugins,key,LibreRules.DRAFT)))button("Проверить на своём тексте",()->testDraft(module,key));
            button(key==null?"Запустить предпросмотр":"Открыть",()->run(module,key,-1)).setTextColor(blue);
        }
        if(key==null){
            button("Установить на устройство",()->{
                for(java.util.Map.Entry<String,?> e:plugins.getAll().entrySet())
                    if(e.getKey().startsWith("module:")&&!e.getKey().contains("_")&&module.source.equals(e.getValue())){
                        plugin(module,e.getKey());return;
                    }
                for(java.util.Map.Entry<String,?> e:plugins.getAll().entrySet()){
                    String id=e.getKey();
                    if(!id.startsWith("module:") || id.contains("_"))continue;
                    try{
                        LibrePlugin current=new LibrePlugin((String)e.getValue());
                        if(!current.name.equals(module.name))continue;
                        new android.app.AlertDialog.Builder(ctx).setTitle("Совпадает название")
                            .setMessage("Название не подтверждает авторство. При замене прежние данные и разрешения будут сброшены. Новый код не получит старое состояние.")
                            .setNegativeButton("Отмена",null)
                            .setNeutralButton("Отдельная копия",(d,i)->install(module,null))
                            .setPositiveButton("Заменить",(d,i)->install(module,id)).show();
                        return;
                    }catch(JSONException ignored){}
                }
                install(module,null);
            });
        }else{
            button(enabled?"Отключить":"Включить",()->{
                plugins.edit().putBoolean(key+"_enabled",!enabled).apply();LibreRules.changed(currentAccount,plugins,key);
                plugin(module,key);
            });
            if(module.options.length()>0)label("Настройки плагина",14,blue);
            for(int i=0;i<module.options.length();i++){
                String pref=key+"_opt"+i;
                Switch v=new Switch(ctx);
                v.setText(module.options.optString(i));
                v.setMinHeight(dp(48));
                v.setTextColor(ink);
                v.setPadding(dp(14),0,dp(14),0);
                v.setChecked(plugins.getBoolean(pref,true));
                v.setOnCheckedChangeListener((b,on)->plugins.edit().putBoolean(pref,on).apply());
                body.addView(v);
            }
            button("Удалить с устройства",()->confirm("Удалить плагин?","Настройки и локальные данные будут удалены.",()->{
                SharedPreferences.Editor changes=plugins.edit();
                for(String k:plugins.getAll().keySet())if(k.equals(key)||k.startsWith(key+"_"))changes.remove(k);
                changes.apply();LibreRules.changed(currentAccount,plugins,key);
                home();
            }));
        }
        button("Код и публикация   ›",()->new android.app.AlertDialog.Builder(ctx)
            .setItems(new String[]{"Редактировать код","Сохранить файл","Поделиться кодом","Опубликовать в каталоге"},(d,i)->{
                if(i==0)edit(module.source);
                if(i==1)filePicker(module.source);
                if(i==2)ctx.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND)
                        .setType("text/plain").putExtra(Intent.EXTRA_TEXT,module.source),"Поделиться"));
                if(i==3)confirm("Открытая публикация","Исходник станет публичным и заменит предыдущую работу аккаунта. Удали личные данные и секреты.",()->catalog("PUT",module.source));
            }).show());
    }

    private JSONObject preview;
    private void run(LibrePlugin module,String key,int action){
        clear();
        int ticket=page;
        label(module.name,22,ink);
        TextView output=label("Запуск…",16,ink);
        if(action<0)preview=null;
        module.execute(plugins,key,action<0?"open":"action",action,"",preview,(result,error)->{
            if(ticket!=page||getParentActivity()==null)return;
            if(error!=null)output.setText(error);
            else{
                output.setText(result.optString("text",""));
                output.setTextIsSelectable(true);
                JSONObject state=result.optJSONObject("state");
                if(state!=null){
                    if(key!=null){plugins.edit().putString(key+"_state",state.toString()).apply();LibreRules.refresh(currentAccount);}
                    else preview=state;
                }
                JSONArray actions=result.optJSONArray("buttons");
                if(actions!=null)for(int i=0;i<Math.min(actions.length(),8);i++){
                    int which=i;
                    String name=actions.optString(i);
                    if(LibrePlugin.label(name))button(name,()->run(module,key,which));
                }
            }
            label("Управление Libre",14,muted);
            button("К плагину",()->plugin(module,key));
        });
    }

    private void catalog(String method,String code){
        if(busy)return;
        clear();
        int ticket=page;
        busy=true;
        button("Мои расширения",this::home);
        note=label("Подключение к Libre Cloud…",15,blue);
        JSONObject bodyJson=null;
        if(code!=null){
            bodyJson=new JSONObject();
            try {bodyJson.put("source",code);}catch(JSONException e){busy=false;return;}
        }
        PrizmaCloud.call(currentAccount,method,"/v1/community/scripts",bodyJson,r->{
            if(page!=ticket || getParentActivity()==null)return;
            busy=false;
            if(r==null||r.code!=200||r.body==null){
                note.setText(r!=null&&r.code==404?"Обнови сервер Libre Cloud. Обмен исходниками через сообщения уже доступен.":"Не удалось открыть каталог. Проверь вход в Libre Cloud и соединение.");
                button("Повторить загрузку",()->catalog("GET",null));
                return;
            }
            try{
                JSONObject result=new JSONObject(r.body);
                JSONArray list=result.getJSONArray("items");
                note.setText(list.length()==0?"Каталог пока пуст":"Публикации участников · последние 50");
                if(result.optBoolean("mine"))button("Снять мою публикацию",()->confirm("Снять с публикации?","Установленные копии останутся.",()->catalog("DELETE",null)));
                EditText query=new EditText(ctx);
                query.setHint("Найти расширение");
                query.setHintTextColor(muted);
                query.setTextColor(ink);
                query.setSingleLine();
                query.setMinHeight(dp(50));
                query.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
                if(list.length()>0)body.addView(query);
                int start=body.getChildCount();
                for(int i=0;i<Math.min(list.length(),50);i++){
                    try{
                        if(list.optString(i).startsWith("// ")){
                            try{
                                LibrePlugin js=new LibrePlugin(list.optString(i));
                                button(js.name+" · JS",()->plugin(js,null));
                            }catch(JSONException ignored){}
                            continue;
                        }
                        LibreScript p=new LibreScript(list.optString(i));
                        button(p.title,()->show(p,null));
                    }catch(IllegalArgumentException ignored){}
                }
                int end=body.getChildCount();
                TextView empty=label("Ничего не найдено",15,muted);
                empty.setVisibility(end==start && list.length()>0?View.VISIBLE:View.GONE);
                query.addTextChangedListener(new android.text.TextWatcher(){
                    public void beforeTextChanged(CharSequence s,int a,int b,int c){}
                    public void afterTextChanged(android.text.Editable e){}
                    public void onTextChanged(CharSequence s,int a,int b,int c){
                        if(ticket!=page)return;
                        String term=s.toString().trim().toLowerCase(java.util.Locale.ROOT);
                        int matches=0;
                        for(int j=start;j<end;j++){
                            TextView v=(TextView)body.getChildAt(j);
                            boolean hit=v.getText().toString().toLowerCase(java.util.Locale.ROOT).contains(term);
                            v.setVisibility(hit?View.VISIBLE:View.GONE);
                            if(hit)matches++;
                        }
                        empty.setVisibility(matches==0?View.VISIBLE:View.GONE);
                    }
                });
            } catch(JSONException e){note.setText("Не удалось прочитать каталог");}
        });
    }
}

package org.telegram.ui;

import org.telegram.messenger.R;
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
import org.telegram.messenger.LibreLocal;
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
                    src=LibreLocal.normalize(src);
                    if(src.startsWith("libre 1"))new LibreScript(src);
                    else new LibrePlugin(src);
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
        scroll.setFillViewport(true);
        scroll.setSmoothScrollingEnabled(true);
        scroll.setFocusableInTouchMode(true);
        scroll.requestFocus();
        scroll.setOverScrollMode(View.OVER_SCROLL_NEVER);
        body=new LinearLayout(c);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16),PrizmaGlassBar.height()+dp(10),dp(16),dp(116));
        scroll.addView(body);
        frame.addView(scroll,new FrameLayout.LayoutParams(-1,-1));
        new PrizmaGlassBar(c,frame,"Сообщество",this::back).follow(scroll);
        draft=store.getString("draft",null);
        home();
        if(launchKey!=null && (LibreRules.allowed(plugins,launchKey,LibreRules.MENU)||LibreRules.allowed(plugins,launchKey,LibreRules.TAB))){
            try{
                LibrePlugin m=new LibrePlugin(plugins.getString(launchKey,""));
                if(m.rules.blocks!=null && LibreRules.allowed(plugins,launchKey,LibreRules.SCREEN))panel(m,launchKey);
                else plugin(m,launchKey);
            }catch(JSONException ignored){}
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
    private void tabs(int active){
        LinearLayout rail=new LinearLayout(ctx);
        rail.setPadding(dp(4),dp(4),dp(4),dp(4));
        GradientDrawable base=new GradientDrawable();
        base.setCornerRadius(dp(21));
        base.setColor(paper);
        rail.setBackground(base);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);
        lp.bottomMargin=dp(14);
        body.addView(rail,lp);
        String[] titles={"Мои","Каталог","Создать"};
        int[] glyphs={R.drawable.msg_settings,R.drawable.msg_groups,R.drawable.msg_edit};
        for(int i=0;i<3;i++){
            int index=i;
            TextView tab=new TextView(ctx);
            tab.setText(titles[i]);
            tab.setTextSize(13);
            tab.setGravity(android.view.Gravity.CENTER);
            tab.setPadding(dp(2),dp(10),dp(2),dp(10));
            tab.setSelected(i==active);
            int color=i==active?blue:muted;
            tab.setTextColor(color);
            android.graphics.drawable.Drawable glyph=ctx.getResources().getDrawable(glyphs[i]).mutate();
            glyph.setTint(color);
            glyph.setBounds(0,0,dp(23),dp(23));
            tab.setCompoundDrawables(null,glyph,null,null);
            tab.setCompoundDrawablePadding(dp(4));
            if(i==active){
                GradientDrawable pill=new GradientDrawable();
                pill.setCornerRadius(dp(17));
                pill.setColor(androidx.core.graphics.ColorUtils.setAlphaComponent(blue,34));
                tab.setBackground(pill);
            }else{
                tab.setOnClickListener(v->{
                    if(index==0)home();
                    else if(index==1)catalog("GET",null);
                    else studio();
                });
                PrizmaMotion.pressable(tab);
            }
            rail.addView(tab,new LinearLayout.LayoutParams(0,-2,1f));
        }
    }
    private void home(){
        clear();
        atHome=true;
        tabs(0);
        installedModules();
    }
    private void studio(){
        clear();
        tabs(2);
        button("API 2.0 · пример Pulse",()->edit(LibreLocal.EXAMPLES[4]));
        button("Собрать без кода",this::builder).setTextColor(blue);
        button("Импорт из файла",()->filePicker(null));
        label("Новый плагин",21,ink).setTypeface(Typeface.DEFAULT_BOLD);
        label("Вставь код из чата или начни с примера. Публикация доступна отдельно после проверки.",15,muted);
        TextView add=button("Вставить код",()->edit(""));
        add.setTypeface(Typeface.DEFAULT_BOLD);
        add.setTextColor(android.graphics.Color.WHITE);
        add.setGravity(android.view.Gravity.CENTER);
        GradientDrawable gradient=new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0xff2358c8,0xff6541c1});
        gradient.setCornerRadius(dp(18));
        add.setBackground(gradient);
        button("Примеры, импорт и запрос для ИИ",this::tools);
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
    }
    private void builder(){
        clear();
        label("Конструктор",22,ink);
        EditText name=new EditText(ctx);
        name.setHint("Название плагина");
        name.setTextColor(ink);
        name.setHintTextColor(muted);
        name.setSingleLine();
        body.addView(name);
        label("Выбери основу",15,blue);
        String[] titles={"Очистка текста","Счётчик с кнопкой в меню","Свежие новости","Цвета Libre","Текст прописными буквами","Текст строчными буквами"};
        RadioGroup choices=new RadioGroup(ctx);
        for(String title:titles){
            RadioButton row=new RadioButton(ctx);
            row.setId(View.generateViewId());
            row.setText(title);
            row.setTextColor(ink);
            row.setMinHeight(dp(48));
            choices.addView(row);
        }
        choices.check(choices.getChildAt(0).getId());
        body.addView(choices);
        EditText color=new EditText(ctx);
        color.setText("#8074EF");
        color.setTextColor(ink);
        color.setVisibility(View.GONE);
        body.addView(color);
        choices.setOnCheckedChangeListener((group,id)->color.setVisibility(id==group.getChildAt(3).getId()?View.VISIBLE:View.GONE));
        button("Проверить и установить",()->{
            int i=choices.indexOfChild(choices.findViewById(choices.getCheckedRadioButtonId()));
            try{
                JSONObject spec=new JSONObject(LibreLocal.EXAMPLES[i>=4?0:i]);
                String title=name.getText().toString().trim();
                spec.put("name",title.isEmpty()?titles[i]:title);
                if(i>=4)spec.put("transform",i==4?"upper":"lower");
                if(i==1)spec.put("menu",spec.getString("name"));
                if(i==3){
                    String hex=color.getText().toString().trim();
                    if(!hex.matches("#[0-9a-fA-F]{6}")){color.setError("Например #8074EF");return;}
                    spec.getJSONObject("theme").put("accent",hex);
                    spec.getJSONObject("player").put("accent",hex);
                    spec.put("profile",hex);
                }
                LibrePlugin m=new LibrePlugin(spec.toString());
                org.telegram.messenger.AndroidUtilities.hideKeyboard(name);
                plugin(m,null);
            }catch(JSONException e){name.setError(e.getMessage());}
        }).setTextColor(blue);
        button("Назад",this::studio);
    }
    private void offline(){
        label("Встроенные · API 2.0",16,blue);
        for(String raw:LibreLocal.EXAMPLES){
            try{
                LibrePlugin item=new LibrePlugin(raw);
                button(item.name,()->plugin(item,null));
            }catch(JSONException e){label("Не удалось прочитать пример",14,muted);}
        }
    }
    private void diagnose(){
        clear();
        int ticket=page;
        label("Проверка на устройстве",20,ink);
        try{
            LibrePlugin sample=new LibrePlugin(LibreLocal.EXAMPLES[1]);
            sample.execute(plugins,null,"action",0,"",null,(out,error)->{
                boolean ok=error==null && out!=null && out.optJSONObject("state")!=null && out.optJSONObject("state").optInt("n")==1;
                label(ok?"Локальные действия работают":"Локальный тест не пройден",16,ink);
            });
        }catch(Exception ex){label("Не удалось прочитать встроенный пример",15,muted);}
        TextView js=label("Проверка JavaScript…",16,ink);
        LibrePlugin.probe((out,error)->{
            if(ticket!=page)return;
            js.setText(error==null?out.optString("text"):error+"\nВстроенные плагины доступны без WebView.");
        });
        label("Тест запускает встроенный пример без передачи данных в сеть.",14,muted);
        button("Готово",this::home);
    }
    private void installedModules(){
        label("Мои плагины",21,ink).setTypeface(Typeface.DEFAULT_BOLD);
        listModules();
        button("Проверить работу плагинов",this::diagnose);
    }
    private void disableAllButton(){
        if(!plugins.getAll().isEmpty())button("Отключить все плагины",()->confirm("Отключить плагины?","Локальные данные сохранятся. Все разрешения будут отозваны.",()->{
            SharedPreferences.Editor e=plugins.edit();
            for(String id:plugins.getAll().keySet())if(id.startsWith("module:")&&!id.contains("_")){
                e.putBoolean(id+"_enabled",false);
                for(int cap=0;cap<LibreRules.KEYS.length;cap++)e.remove(LibreRules.grant(id,cap));
            }
            e.apply();LibreRules.refresh(currentAccount);home();
        }));
    }
    private void listModules(){
        int count=0;
        for(String key:plugins.getAll().keySet()) if(key.startsWith("module:") && !key.contains("_")){
            try{
                LibrePlugin plugin=new LibrePlugin(plugins.getString(key,""));
                button(plugin.name+(plugins.getBoolean(key+"_enabled",true)?"":" · выключен"),()->plugin(plugin,key));
                count++;
            }catch(JSONException invalid){
                button("Не удалось прочитать плагин",()->new android.app.AlertDialog.Builder(ctx)
                    .setItems(new String[]{"Исправить код","Удалить"},(d,i)->{
                        if(i==0)edit(plugins.getString(key,""));
                        else confirm("Удалить плагин?","Локальные данные будут удалены.",()->removeModule(key));
                    }).show());
            }
        }
        for(String key:store.getAll().keySet()) if(key.startsWith("src_")){
            try {
                LibreScript program=new LibreScript(store.getString(key,""));
                button(program.title,()->show(program,key));
                count++;
            } catch(IllegalArgumentException ignored){}
        }
        if(count==0){
            label("Попробуй готовый плагин или собери свой.",15,muted);
            button("Создать без кода",this::builder);
            offline();
            button("Открыть каталог",()->catalog("GET",null)).setTextColor(blue);
        }else disableAllButton();
    }
    private static final String AI_PROMPT="Напиши плагин Libre для Android. Моя задача — [опиши задачу]. Верни только JavaScript без Markdown. Первая строка строго // {\"api\":1,\"name\":\"Название\",\"draft\":false,\"options\":[]}. Дальше синхронная функция run({event,action,input,settings,state}), возвращающая объект {text,buttons,state}. event — open, action или draft. action — индекс кнопки с нуля или -1. До 8 коротких кнопок, до 8 настроек-переключателей (по умолчанию true). state — JSON-объект до 4096 символов. Для обработки черновика укажи draft:true, при event draft обработай input и верни {text}. Нет сети, DOM, Android API и библиотек. До 16384 символов кода. Необязательная вторая строка с правами, оставь только нужные поля из примера. round 0.1–0.5, press 0.9–1, travel 0–2, cover 0.65–1. feed — обратная польская запись до 48 элементов, base fresh media interest rate hours length affinity, числа, + - * / min max. Пример:\n"+LibrePlugin.DEMO;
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
            String code;
            try{code=LibreLocal.normalize(editor.getText().toString());}
            catch(JSONException e){editor.setError(e.getMessage());return;}
            if(code.isEmpty()){editor.setError("Вставь код");return;}
            if(code.startsWith("// ")){
                try{
                    LibrePlugin module=new LibrePlugin(code);
                    org.telegram.messenger.AndroidUtilities.hideKeyboard(editor);
                    plugin(module,null);
                }catch(JSONException e){editor.setError(e.getMessage());}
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
    private void removeModule(String key){
        SharedPreferences.Editor e=plugins.edit();
        for(String k:plugins.getAll().keySet())if(k.equals(key)||k.startsWith(key+"_"))e.remove(k);
        e.apply();
        LibreRules.changed(currentAccount,plugins,key);
        home();
    }
    private void install(LibrePlugin module,String old){permissions(module,null,old);}
    private void permissions(LibrePlugin module,String key,String old){
        String id=key==null?"module:"+java.util.UUID.randomUUID():key;
        java.util.ArrayList<Integer> caps=new java.util.ArrayList<>();
        java.util.ArrayList<String> labels=new java.util.ArrayList<>();
        for(int i=0;i<LibreRules.KEYS.length;i++)if(module.rules.requested[i]){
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
        label(module.local!=null?"Локальный · работает без WebView":"JavaScript · изолированная среда",14,blue);
        label(module.draft?"Доступ к тексту только при вызове из чата с подтверждением":"Без доступа к чатам и сети",14,muted);
        boolean enabled=key==null || plugins.getBoolean(key+"_enabled",true);
        int requested=0,granted=0;
        for(int i=0;i<LibreRules.KEYS.length;i++)if(module.rules.requested[i]){
            requested++;
            if(key!=null && plugins.getBoolean(LibreRules.grant(key,i),false))granted++;
        }
        if(requested>0 && key==null){
            java.util.ArrayList<String> rights=new java.util.ArrayList<>();
            for(int cap=0;cap<LibreRules.KEYS.length;cap++)if(module.rules.requested[cap])rights.add(LibreRules.NAMES[cap]);
            label("Запрашивает · "+android.text.TextUtils.join(", ",rights),14,muted);
        }
        if(requested>0 && key!=null)button("Разрешения   "+granted+" из "+requested+"   ›",()->permissions(module,key,null));
        if(key!=null && module.rules.requested[LibreRules.EVENTS]){
            button("Сбросить счётчики",()->confirm("Обнулить активность?","Будут удалены только счётчики этого плагина.",()->{
                plugins.edit().remove(key+"_chats").remove(key+"_feed").apply();
                plugin(module,key);
            }));
        }
        if(key!=null&&enabled&&requested>0&&granted==0)label("Права выключены. Открой раздел разрешений, чтобы применить изменения.",14,muted);
        if(enabled){
            if(module.draft && (key==null||LibreRules.allowed(plugins,key,LibreRules.DRAFT)))button("Проверить на своём тексте",()->testDraft(module,key));
            if(module.rules.blocks!=null && (key==null || LibreRules.allowed(plugins,key,LibreRules.SCREEN)))
                button(key==null?"Предпросмотр экрана":"Открыть экран",()->panel(module,key)).setTextColor(blue);
            else button(key==null?"Запустить предпросмотр":"Открыть",()->run(module,key,-1)).setTextColor(blue);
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
                removeModule(key);
            }));
        }
        button("Код и публикация   ›",()->new android.app.AlertDialog.Builder(ctx)
            .setItems(new String[]{"Редактировать код","Сохранить файл","Поделиться кодом","Опубликовать в каталоге"},(d,i)->{
                if(i==0)edit(module.editable());
                if(i==1)filePicker(module.source);
                if(i==2)ctx.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND)
                        .setType("text/plain").putExtra(Intent.EXTRA_TEXT,module.source),"Поделиться"));
                if(i==3)confirm("Открытая публикация","Исходник станет публичным и заменит предыдущую работу аккаунта. Удали личные данные и секреты.",()->catalog("PUT",module.source));
            }).show());
    }

    private boolean granted(String key,int cap){
        return currentAccount==UserConfig.selectedAccount && key!=null && LibreRules.allowed(plugins,key,LibreRules.SCREEN)&&LibreRules.allowed(plugins,key,cap);
    }
    private void transport(String key,int direction){
        if(!granted(key,LibreRules.PLAYBACK))return;
        org.telegram.messenger.MediaController mc=org.telegram.messenger.MediaController.getInstance();
        org.telegram.messenger.MessageObject track=mc.getPlayingMessageObject();
        if(track==null || !track.isMusic() || track.currentAccount!=currentAccount){
            Toast.makeText(ctx,"Сначала включи музыку",Toast.LENGTH_SHORT).show();return;
        }
        if(direction<0)mc.playPreviousMessage();
        else if(direction>0)mc.playNextMessage();
        else if(mc.isMessagePaused())mc.playMessage(track);
        else mc.pauseMessage(track);
    }
    private TextView tile(String text,int size){
        TextView v=label(text,size,ink);
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(paper);bg.setCornerRadius(dp(20));
        v.setBackground(bg);v.setPadding(dp(18),dp(18),dp(18),dp(18));
        ((LinearLayout.LayoutParams)v.getLayoutParams()).bottomMargin=dp(9);
        return v;
    }
    private void panel(LibrePlugin m,String key){
        clear();
        int ticket=page;
        LibreRules r=m.rules;
        label((key==null?"Предпросмотр · ":"Плагин · ")+m.name,15,blue);
        for(int i=0;i<r.blocks.length();i++){
            JSONObject block=r.blocks.optJSONObject(i);
            String type=block.optString("type"), caption=block.optString("title","");
            if(!caption.isEmpty())label(caption,16,blue);
            switch(type){
                case "title":label(block.optString("text"),25,ink).setTypeface(Typeface.DEFAULT_BOLD);break;
                case "text":tile(block.optString("text"),16);break;
                case "tool":button("Запустить инструмент",()->run(m,key,-1));break;
                case "events":
                    tile(granted(key,LibreRules.EVENTS)?"Открытия чатов   "+plugins.getLong(key+"_chats",0)+"\nОткрытия ленты   "+plugins.getLong(key+"_feed",0):"Счётчики · нет доступа",17);
                    break;
                case "stats":
                    TextView stats=tile("Статистика · нет доступа",17);
                    if(granted(key,LibreRules.STATS)){
                        stats.setText("Загрузка…");
                        org.telegram.messenger.PrizmaListening.load(UserConfig.getInstance(currentAccount).getClientUserId(),2,data->{
                            if(ticket==page && granted(key,LibreRules.STATS))stats.setText(data.failed?"Статистика недоступна":data.plays+" прослушиваний\n"+data.unique+" разных треков · "+data.ms/60000+" мин");
                        });
                    }
                    break;
                case "track":
                    TextView track=tile("Музыка · нет доступа",18);
                    if(granted(key,LibreRules.PLAYBACK)){
                        track.post(new Runnable(){
                            public void run(){
                                if(page!=ticket || !track.isAttachedToWindow() || !granted(key,LibreRules.PLAYBACK))return;
                                org.telegram.messenger.MessageObject song=org.telegram.messenger.MediaController.getInstance().getPlayingMessageObject();
                                String value=song!=null && song.currentAccount==currentAccount && song.isMusic()?song.getMusicTitle()+"\n"+song.getMusicAuthor():"Нет активного трека";
                                if(!value.contentEquals(track.getText()))track.setText(value);
                                track.postDelayed(this,900);
                            }
                        });
                    }
                    break;
                case "settings":
                case "feed":
                case "player":
                    if(!granted(key,LibreRules.NAVIGATE)){tile("Переходы · нет доступа",15);break;}
                    button(type.equals("feed")?"Открыть ленту":type.equals("player")?"Полный плеер":"Настройки Libre",()->{
                        if(!granted(key,LibreRules.NAVIGATE))return;
                        if(type.equals("settings"))presentFragment(new PrizmaSettingsActivity());
                        else if(type.equals("feed"))presentFragment(new PrizmaFeedActivity(new android.os.Bundle()));
                        else org.telegram.ui.Components.PrizmaFullPlayer.show(ctx);
                    });
                    break;
                case "seek":
                    if(!granted(key,LibreRules.PLAYBACK)){tile("Перемотка · нет доступа",15);break;}
                    SeekBar seek=new SeekBar(ctx);
                    seek.setContentDescription("Позиция воспроизведения");
                    seek.setMax(1000);
                    body.addView(seek,new LinearLayout.LayoutParams(-1,dp(48)));
                    seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
                        org.telegram.messenger.MessageObject initial;
                        public void onStartTrackingTouch(SeekBar v){
                            initial=org.telegram.messenger.MediaController.getInstance().getPlayingMessageObject();
                        }
                        public void onProgressChanged(SeekBar v,int p,boolean user){}
                        public void onStopTrackingTouch(SeekBar v){
                            org.telegram.messenger.MediaController mc=org.telegram.messenger.MediaController.getInstance();
                            if(granted(key,LibreRules.PLAYBACK)&&initial!=null&&initial.currentAccount==currentAccount&&initial.isMusic()&&mc.getPlayingMessageObject()==initial)
                                mc.seekToProgress(initial,v.getProgress()/1000f);
                            initial=null;
                        }
                    });
                    seek.post(new Runnable(){
                        public void run(){
                            if(page!=ticket||!seek.isAttachedToWindow()||!granted(key,LibreRules.PLAYBACK))return;
                            org.telegram.messenger.MessageObject song=org.telegram.messenger.MediaController.getInstance().getPlayingMessageObject();
                            boolean music=song!=null&&song.currentAccount==currentAccount&&song.isMusic();
                            seek.setEnabled(music);
                            if(!seek.isPressed())seek.setProgress(music?(int)(song.audioProgress*1000):0);
                            seek.postDelayed(this,500);
                        }
                    });
                    break;
                case "controls":
                    if(!granted(key,LibreRules.PLAYBACK)){tile("Управление музыкой · нет доступа",15);break;}
                    LinearLayout row=new LinearLayout(ctx);
                    body.addView(row,new LinearLayout.LayoutParams(-1,-2));
                    for(int j=0;j<3;j++){
                        int direction=j-1;
                        Button b=new Button(ctx);
                        b.setAllCaps(false);b.setText(new String[]{"Назад","Пуск / пауза","Далее"}[j]);
                        b.setOnClickListener(v->transport(key,direction));
                        row.addView(b,new LinearLayout.LayoutParams(0,-2,1f));
                    }
                    break;
            }
        }
        button("Управление плагином",()->plugin(m,key));
        if(granted(key,LibreRules.ANIMATION)&&PrizmaMotion.lively()){
            float[] dy=r.offsets.clone();
            for(int j=0;j<dy.length;j++)dy[j]*=ctx.getResources().getDisplayMetrics().density;
            for(int j=1;j<body.getChildCount()-1;j++){
                View v=body.getChildAt(j);
                android.animation.ObjectAnimator.ofPropertyValuesHolder(v,
                    android.animation.PropertyValuesHolder.ofFloat(View.SCALE_X,r.scales),
                    android.animation.PropertyValuesHolder.ofFloat(View.SCALE_Y,r.scales),
                    android.animation.PropertyValuesHolder.ofFloat(View.TRANSLATION_Y,dy)).setDuration(r.duration).start();
            }
        }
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
            if(error!=null){
                button("Исправить код",()->edit(module.editable()));
                button("Открыть встроенные плагины",()->catalog("GET",null));
            }
            button("К плагину",()->plugin(module,key));
        });
    }

    private void catalog(String method,String code){
        if(busy)return;
        clear();
        int ticket=page;
        busy=true;
        tabs(1);
        offline();
        note=label("Подключение к Libre Cloud…",15,blue);
        JSONObject bodyJson=null;
        if(code!=null){
            bodyJson=new JSONObject();
            try {bodyJson.put("source",code);}catch(JSONException e){busy=false;return;}
        }
        org.telegram.messenger.AndroidUtilities.runOnUIThread(()->{
            if(page!=ticket||!busy||getParentActivity()==null)return;
            busy=false;
            note.setText("Сервер пока не ответил. Встроенные плагины доступны выше.");
            button("Проверить каталог",()->catalog("GET",null));
        },15000);
        PrizmaCloud.call(currentAccount,method,"/v1/community/scripts",bodyJson,r->{
            if(page!=ticket || getParentActivity()==null)return;
            busy=false;
            if(r==null||r.code!=200||r.body==null){
                note.setText(r!=null&&r.code==404?"Обнови сервер Libre Cloud. Обмен исходниками через сообщения уже доступен.":"Не удалось открыть каталог. Проверь вход в Libre Cloud и соединение.");
                if(r!=null && r.code>0)note.append(" · HTTP "+r.code);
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
                                button(js.name+(js.local==null?" · JS":" · Локальный"),()->plugin(js,null));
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

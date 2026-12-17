package org.telegram.ui.Wallet;

import android.content.*;
import android.graphics.*;
import android.view.View;
import android.widget.FrameLayout;
import org.telegram.ui.ActionBar.AlertDialog;

public final class LibreCardFinish extends View implements SharedPreferences.OnSharedPreferenceChangeListener {
    public static void choose(Context context, long uid) {
        SharedPreferences store = context.getSharedPreferences("libre_card",0);
        String key = "finish_" + uid;
        int selected = store.getInt(key,0);
        android.widget.LinearLayout menu = new android.widget.LinearLayout(context);
        menu.setOrientation(android.widget.LinearLayout.VERTICAL);
        AlertDialog dialog = new AlertDialog.Builder(context)
            .setTitle("Оформление GRAM")
            .setMessage("В вашем профиле и в разделе «Деньги». Видно только на этом устройстве.")
            .setView(menu).setNegativeButton("Закрыть", null).create();
        for (int i=0; i<names.length; i++) {
            final int index = i;
            android.widget.TextView row = new android.widget.TextView(context);
            row.setGravity(android.view.Gravity.CENTER_VERTICAL);
            row.setText(names[i] + (selected == i ? "   ✓" : ""));
            row.setTextSize(16);
            row.setTextColor(org.telegram.ui.ActionBar.Theme.getColor(org.telegram.ui.ActionBar.Theme.key_windowBackgroundWhiteBlackText));
            row.setSelected(selected == i);
            int unit = org.telegram.messenger.AndroidUtilities.dp(4);
            row.setPadding(unit*5,0,unit*4,0);
            int[] stops = i==0 ? new int[]{0xff398cdf,0xff1550a4} : colors[i].clone();
            for (int j=0;j<stops.length;j++) stops[j] |= 0xff000000;
            android.graphics.drawable.GradientDrawable swatch = new android.graphics.drawable.GradientDrawable(
                android.graphics.drawable.GradientDrawable.Orientation.TL_BR, stops);
            swatch.setSize(unit*12,unit*8);
            swatch.setCornerRadius(unit*2);
            row.setCompoundDrawablesRelativeWithIntrinsicBounds(swatch,null,null,null);
            row.setCompoundDrawablePadding(unit*3);
            row.setBackground(org.telegram.ui.ActionBar.Theme.getSelectorDrawable(false));
            row.setOnClickListener(v -> {
                store.edit().putInt(key,index).apply();
                dialog.dismiss();
            });
            org.telegram.ui.Components.PrizmaMotion.pressable(row);
            menu.addView(row,new android.widget.LinearLayout.LayoutParams(-1,unit*14));
        }
        dialog.show();
    }

    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        prefs.registerOnSharedPreferenceChangeListener(this);
        onSharedPreferenceChanged(prefs,key);
    }

    @Override protected void onDetachedFromWindow() {
        prefs.unregisterOnSharedPreferenceChangeListener(this);
        super.onDetachedFromWindow();
    }

    @Override public void onSharedPreferenceChanged(SharedPreferences store, String changed) {
        if (!key.equals(changed)) return;
        int next = store.getInt(key,0);
        if (next == style || next < 0 || next >= colors.length) return;
        style = next;
        update();
        setAlpha(0f);
        animate().alpha(1f).setDuration(240).start();
    }

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final SharedPreferences prefs;
    private final String key;
    private int style;
    private Shader shader, light;
    private static final String[] names = {"Telegram", "Графит и золото", "Малахит", "Северное сияние"};
    private static final int[][] colors = {
        {}, {0x99121110,0xaa332c21,0xccad7100}, {0xaa004438,0x99129665,0xaa075263},
        {0x991f2377,0xaa5451b3,0xaa008fbb}
    };

    static void attach(WalletCardComponent card, long uid) {
        FrameLayout face = card.getFrontFace();
        if (face == null) return;
        LibreCardFinish finish = new LibreCardFinish(card.getContext(), uid);
        face.addView(finish, 0, new FrameLayout.LayoutParams(-1,-1));
        card.setFinishListener(v -> {
            choose(v.getContext(), uid);
            return true;
        });
    }

    private LibreCardFinish(Context c,long uid) {
        super(c);
        prefs = c.getSharedPreferences("libre_card",0);
        key = "finish_" + uid;
        style = prefs.getInt(key,0);
        if(style<0 || style>=colors.length)style=0;
    }

    protected void onSizeChanged(int w,int h,int oldW,int oldH) { update(); }

    private void update() {
        if (style > 0 && getWidth()>0)
            light=new RadialGradient(getWidth()*.82f,getHeight()*.12f,getWidth()*.64f,
                new int[]{0x66ffffff,style==1?0x48ffc378:style==2?0x565fffdc:0x619fafff,0x00ffffff},
                new float[]{0,.38f,1},Shader.TileMode.CLAMP);
        if (style > 0 && getWidth()>0)
            paint.setShader(shader = new LinearGradient(0,0,getWidth(),getHeight(),colors[style],null,Shader.TileMode.CLAMP));
        invalidate();
    }

    protected void onDraw(Canvas c) {
        if (style == 0) return;
        float w=getWidth(), h=getHeight();
        paint.setStyle(Paint.Style.FILL);
        c.drawRoundRect(0,0,w,h,h*.08f,h*.08f,paint);
        paint.setShader(light);
        c.drawRoundRect(0,0,w,h,h*.08f,h*.08f,paint);
        paint.setShader(null);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(w*.0025f);
        paint.setColor(0x42ffffff);
        c.drawRoundRect(1,1,w-1,h-1,h*.08f,h*.08f,paint);
        paint.setColor(Color.WHITE);
        paint.setShader(shader);
    }
}

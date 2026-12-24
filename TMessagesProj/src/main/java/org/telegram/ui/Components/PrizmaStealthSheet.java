package org.telegram.ui.Components;

import org.telegram.utils.wallpaper.drawable.MotionBackgroundDrawable;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.animation.OvershootInterpolator;

import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.telegram.messenger.AndroidUtilities;
import org.telegram.messenger.PrizmaConfig;
import org.telegram.ui.ActionBar.BaseFragment;
import org.telegram.ui.ActionBar.BottomSheet;
import org.telegram.ui.ActionBar.Theme;
import org.telegram.ui.PrizmaSettingsActivity;

public class PrizmaStealthSheet {
    public static void show(Context context, BaseFragment fragment) {
        if (fragment != null) {
            fragment.presentFragment(new PrizmaSettingsActivity());
        }
    }

    public static LinearLayout paletteRow(Context context) {
        LinearLayout row = new LinearLayout(context);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(0, AndroidUtilities.dp(2), 0, AndroidUtilities.dp(12));

        final Swatch[] swatches = new Swatch[PrizmaWallpaper.PALETTES.length];
        for (int i = 0; i < swatches.length; i++) {
            final int index = i;
            Swatch s = new Swatch(context, index);
            swatches[i] = s;
            s.setOnClickListener(v -> {
                PrizmaConfig.setLiveWallpaperPalette(index);
                PrizmaWallpaper.invalidate();
                for (Swatch other : swatches) {
                    other.invalidate();
                }
            });
            row.addView(s, LayoutHelper.createLinear(44, 44, 0, 0, i == swatches.length - 1 ? 0 : 12, 0));
        }
        return row;
    }

    private static class Swatch extends View {
        private final int index;
        private final MotionBackgroundDrawable preview;
        private final Paint ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF bounds = new RectF();
        private final android.graphics.Path clip = new android.graphics.Path();

        Swatch(Context context, int index) {
            super(context);
            this.index = index;
            this.preview = PrizmaWallpaper.preview(index);
            ringPaint.setStyle(Paint.Style.STROKE);
            ringPaint.setStrokeWidth(AndroidUtilities.dp(2.5f));
        }

        @Override
        protected void onDraw(Canvas canvas) {
            int pad = AndroidUtilities.dp(2);
            bounds.set(pad, pad, getWidth() - pad, getHeight() - pad);
            float r = bounds.width() / 2f;
            clip.reset();
            clip.addCircle(bounds.centerX(), bounds.centerY(), r, android.graphics.Path.Direction.CW);
            canvas.save();
            canvas.clipPath(clip);
            preview.setBounds((int) bounds.left, (int) bounds.top, (int) bounds.right, (int) bounds.bottom);
            preview.draw(canvas);
            canvas.restore();
            if (index == PrizmaWallpaper.clampPalette(PrizmaConfig.liveWallpaperPalette())) {
                ringPaint.setColor(Theme.getColor(Theme.key_windowBackgroundWhiteBlackText));
                canvas.drawCircle(bounds.centerX(), bounds.centerY(), r + AndroidUtilities.dp(1f), ringPaint);
            }
        }
    }

    public static void showIconPicker(Context context) {
        final int textColor = Theme.getColor(Theme.key_windowBackgroundWhiteBlackText);
        final int grayColor = Theme.getColor(Theme.key_windowBackgroundWhiteGrayText);

        LinearLayout root = new LinearLayout(context);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(AndroidUtilities.dp(14), AndroidUtilities.dp(16), AndroidUtilities.dp(14), AndroidUtilities.dp(14));

        TextView title = new TextView(context);
        title.setText("Иконка приложения");
        title.setTextColor(textColor);
        title.setTextSize(19);
        title.setTypeface(AndroidUtilities.bold());
        title.setPadding(AndroidUtilities.dp(6), 0, 0, AndroidUtilities.dp(10));
        root.addView(title);

        final BottomSheet[] ref = new BottomSheet[1];
        LinearLayout own = new LinearLayout(context);
        own.setOrientation(LinearLayout.HORIZONTAL);
        own.setGravity(Gravity.CENTER_VERTICAL);
        own.setPadding(AndroidUtilities.dp(6), AndroidUtilities.dp(8), AndroidUtilities.dp(10), AndroidUtilities.dp(8));
        own.setBackground(Theme.createSelectorDrawable(Theme.getColor(Theme.key_listSelector), 2));
        android.widget.ImageView plus = new android.widget.ImageView(context);
        plus.setImageResource(org.telegram.messenger.R.drawable.msg_gallery);
        plus.setColorFilter(textColor);
        plus.setScaleType(android.widget.ImageView.ScaleType.CENTER);
        android.graphics.drawable.GradientDrawable plusBg = new android.graphics.drawable.GradientDrawable();
        plusBg.setCornerRadius(AndroidUtilities.dp(11));
        plusBg.setColor(Theme.multAlpha(textColor, 0.07f));
        plus.setBackground(plusBg);
        own.addView(plus, LayoutHelper.createLinear(46, 46, Gravity.CENTER_VERTICAL, 0, 0, 14, 0));
        LinearLayout ownTexts = new LinearLayout(context);
        ownTexts.setOrientation(LinearLayout.VERTICAL);
        TextView ownName = new TextView(context);
        ownName.setText("Своя картинка");
        ownName.setTextColor(textColor);
        ownName.setTextSize(16);
        ownTexts.addView(ownName);
        TextView ownSub = new TextView(context);
        ownSub.setText("любая картинка из галереи — иконкой Libre на рабочем столе");
        ownSub.setTextColor(grayColor);
        ownSub.setTextSize(13);
        ownTexts.addView(ownSub);
        own.addView(ownTexts, LayoutHelper.createLinear(0, LayoutHelper.WRAP_CONTENT, 1f, Gravity.CENTER_VERTICAL));
        own.setOnClickListener(v -> {
            if (ref[0] != null) ref[0].dismiss();
            if (context instanceof android.app.Activity) PrizmaAppIcon.pick((android.app.Activity) context);
        });
        root.addView(own, LayoutHelper.createLinear(LayoutHelper.MATCH_PARENT, LayoutHelper.WRAP_CONTENT));
        for (org.telegram.ui.LauncherIconController.LauncherIcon icon : org.telegram.ui.LauncherIconController.LauncherIcon.values()) {
            LinearLayout row = new LinearLayout(context);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(AndroidUtilities.dp(6), AndroidUtilities.dp(8), AndroidUtilities.dp(10), AndroidUtilities.dp(8));
            row.setBackground(Theme.createSelectorDrawable(Theme.getColor(Theme.key_listSelector), 2));

            android.widget.FrameLayout preview = new android.widget.FrameLayout(context);
            preview.setClipToOutline(true);
            android.graphics.drawable.GradientDrawable clip = new android.graphics.drawable.GradientDrawable();
            clip.setCornerRadius(AndroidUtilities.dp(11));
            preview.setBackground(clip);
            android.widget.ImageView bgIv = new android.widget.ImageView(context);
            bgIv.setScaleType(android.widget.ImageView.ScaleType.CENTER_CROP);
            try { bgIv.setImageResource(icon.background); } catch (Throwable ignore) {}
            preview.addView(bgIv, LayoutHelper.createFrame(46, 46));
            android.widget.ImageView fgIv = new android.widget.ImageView(context);
            fgIv.setScaleType(android.widget.ImageView.ScaleType.CENTER_CROP);
            try { fgIv.setImageResource(icon.foreground); } catch (Throwable ignore) {}
            preview.addView(fgIv, LayoutHelper.createFrame(46, 46));
            android.view.ViewOutlineProvider op = new android.view.ViewOutlineProvider() {
                @Override
                public void getOutline(View view, android.graphics.Outline outline) {
                    outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), AndroidUtilities.dp(11));
                }
            };
            preview.setOutlineProvider(op);
            row.addView(preview, LayoutHelper.createLinear(46, 46, Gravity.CENTER_VERTICAL, 0, 0, 14, 0));

            TextView name = new TextView(context);
            try { name.setText(getString(icon.title)); } catch (Throwable e) { name.setText(icon.key); }
            name.setTextColor(textColor);
            name.setTextSize(16);
            row.addView(name, LayoutHelper.createLinear(0, LayoutHelper.WRAP_CONTENT, 1f, Gravity.CENTER_VERTICAL));

            if (org.telegram.ui.LauncherIconController.isEnabled(icon)) {
                TextView check = new TextView(context);
                check.setText("✓");
                check.setTextColor(0xff4CC764);
                check.setTextSize(18);
                check.setTypeface(AndroidUtilities.bold());
                row.addView(check, LayoutHelper.createLinear(LayoutHelper.WRAP_CONTENT, LayoutHelper.WRAP_CONTENT, Gravity.CENTER_VERTICAL));
            }

            final org.telegram.ui.LauncherIconController.LauncherIcon fIcon = icon;
            row.setOnClickListener(v -> {
                try {
                    org.telegram.ui.LauncherIconController.setIcon(fIcon);
                    android.widget.Toast.makeText(context, "Иконка изменена", android.widget.Toast.LENGTH_SHORT).show();
                } catch (Throwable ignore) {}
                if (ref[0] != null) ref[0].dismiss();
            });
            root.addView(row, LayoutHelper.createLinear(LayoutHelper.MATCH_PARENT, LayoutHelper.WRAP_CONTENT));
        }

        ScrollView scroll = new ScrollView(context);
        scroll.addView(root, new ScrollView.LayoutParams(LayoutHelper.MATCH_PARENT, LayoutHelper.WRAP_CONTENT));
        BottomSheet.Builder b = new BottomSheet.Builder(context);
        b.setCustomView(scroll);
        ref[0] = b.create();
        try { ref[0].fixNavigationBar(Theme.getColor(Theme.key_windowBackgroundWhite)); } catch (Throwable ignore) {}
        ref[0].show();
    }

    private static String getString(int res) {
        return org.telegram.messenger.LocaleController.getString(res);
    }

    public static void showPhoneRoller(Context context) {
        final int textColor = Theme.getColor(Theme.key_windowBackgroundWhiteBlackText);
        final int grayColor = Theme.getColor(Theme.key_windowBackgroundWhiteGrayText);

        LinearLayout root = new LinearLayout(context);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setPadding(AndroidUtilities.dp(22), AndroidUtilities.dp(22), AndroidUtilities.dp(22), AndroidUtilities.dp(16));

        TextView title = new TextView(context);
        title.setText("Номер для профиля");
        title.setTextColor(textColor);
        title.setTextSize(21);
        title.setTypeface(AndroidUtilities.bold());
        root.addView(title);

        TextView hint = new TextView(context);
        hint.setText("Выберите длину и крутите до понравившегося варианта. Это маска только на вашем устройстве. Номер Telegram не изменится.");
        hint.setTextColor(grayColor);
        hint.setGravity(Gravity.CENTER);
        hint.setTextSize(14);
        root.addView(hint, LayoutHelper.createLinear(-1, -2, 0, 8, 0, 12));

        final BottomSheet[] ref = new BottomSheet[1];
        final int accent = Theme.getColor(Theme.key_featuredStickers_addButton);
        final String[] current = {PrizmaConfig.fakePhoneNumber()};
        final int[] digits = {Math.max(4, Math.min(8, current[0].replace(" ", "").length()-4))};
        TextView reel = rollerButton(context, current[0], false);
        reel.setTextDirection(View.TEXT_DIRECTION_LTR);
        reel.setTextSize(24);
        reel.setTypeface(android.graphics.Typeface.MONOSPACE, android.graphics.Typeface.BOLD);
        reel.setSingleLine();
        if (android.os.Build.VERSION.SDK_INT >= 26) reel.setAutoSizeTextTypeUniformWithConfiguration(14, 26, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        reel.setBackground(PrizmaShape.fill(Theme.multAlpha(accent,.12f), AndroidUtilities.dp(20)));
        reel.setTextColor(accent);
        root.addView(reel, LayoutHelper.createLinear(-1, 86, 0, 6, 0, 8));
        TextView caption = new TextView(context);
        caption.setText("Количество цифр после +888");
        caption.setTextColor(grayColor);
        root.addView(caption);
        LinearLayout choices = new LinearLayout(context);
        root.addView(choices,LayoutHelper.createLinear(-1,48,0,6,0,6));
        TextView more = rollerButton(context, "Крутить рулетку", false);
        root.addView(more, LayoutHelper.createLinear(-1, 48, 0, 6, 0, 8));
        TextView chooseBtn = rollerButton(context, "Применить номер", true);
        root.addView(chooseBtn, LayoutHelper.createLinear(-1, 50));
        android.animation.ValueAnimator roll = android.animation.ValueAnimator.ofInt(0, 12);
        roll.setDuration(460);
        roll.setInterpolator(new android.view.animation.DecelerateInterpolator());
        int[] previous = {-1};
        roll.addUpdateListener(a -> {
            int step = (Integer)a.getAnimatedValue();
            if (step == previous[0]) return;
            previous[0] = step;
            reel.setText(step == 12 ? current[0] : PrizmaConfig.randomFakePhoneNumber(digits[0]));
            reel.setTranslationY(AndroidUtilities.dp(4)*(1-a.getAnimatedFraction()));
        });
        roll.addListener(new android.animation.AnimatorListenerAdapter(){
            @Override public void onAnimationEnd(android.animation.Animator a){
                reel.setText(current[0]);
                reel.setTranslationY(0);
                chooseBtn.setEnabled(true);
                chooseBtn.setAlpha(1);
                reel.announceForAccessibility(current[0]);
            }
        });
        Runnable spin = () -> {
            roll.cancel();
            previous[0]=-1;
            String old=current[0];
            do { current[0]=PrizmaConfig.randomFakePhoneNumber(digits[0]); } while(old.equals(current[0]));
            if(PrizmaConfig.liteMode() || (android.os.Build.VERSION.SDK_INT>=26 && !android.animation.ValueAnimator.areAnimatorsEnabled())){
                reel.setText(current[0]);
                return;
            }
            chooseBtn.setEnabled(false);
            chooseBtn.setAlpha(.55f);
            roll.start();
        };
        more.setOnClickListener(v -> spin.run());
        PrizmaMotion.pressable(more);
        PrizmaMotion.pressable(chooseBtn);
        Runnable mark = () -> {
            for(int i=0;i<choices.getChildCount();i++){
                TextView chip=(TextView)choices.getChildAt(i);
                boolean selected=digits[0]==i+4;
                chip.setSelected(selected);
                chip.setBackground(PrizmaShape.fill(selected?accent:Theme.multAlpha(textColor,.06f),AndroidUtilities.dp(12)));
                chip.setTextColor(selected?0xffffffff:textColor);
            }
        };
        for(int n=4;n<=8;n++){
            final int len=n;
            TextView chip=rollerButton(context,String.valueOf(n),false);
            choices.addView(chip, LayoutHelper.createLinear(0,48,1f,3,0,3,0));
            chip.setOnClickListener(v->{digits[0]=len;mark.run();spin.run();});
            PrizmaMotion.pressable(chip);
        }
        mark.run();
        TextView restore = rollerButton(context,"Вернуть сохранённый вариант",false);
        restore.setOnClickListener(v->{
            roll.cancel();
            current[0]=PrizmaConfig.fakePhoneNumber();
            digits[0]=current[0].replace(" ","").length()-4;
            reel.setText(current[0]);
            mark.run();
        });
        root.addView(restore, LayoutHelper.createLinear(-1,48,0,8,0,0));
        if (PrizmaConfig.fakePhone()) {
            TextView reset = rollerButton(context, "Показывать настоящий номер", false);
            reset.setOnClickListener(v -> {
                PrizmaConfig.setFakePhone(false);
                org.telegram.messenger.NotificationCenter.getInstance(org.telegram.messenger.UserConfig.selectedAccount)
                        .postNotificationName(org.telegram.messenger.NotificationCenter.updateInterfaces,
                                org.telegram.messenger.MessagesController.UPDATE_MASK_NAME);
                ref[0].dismiss();
            });
            root.addView(reset, LayoutHelper.createLinear(-1, 48, 0, 8, 0, 0));
        }
        chooseBtn.setOnClickListener(v -> {
            PrizmaConfig.setFakePhoneNumber(current[0]);
            PrizmaConfig.setFakePhone(true);
            try {
                int acc = org.telegram.messenger.UserConfig.selectedAccount;
                org.telegram.messenger.NotificationCenter.getInstance(acc).postNotificationName(
                        org.telegram.messenger.NotificationCenter.updateInterfaces,
                        org.telegram.messenger.MessagesController.UPDATE_MASK_NAME);
            } catch (Throwable ignore) {}
            if (ref[0] != null) ref[0].dismiss();
            android.widget.Toast.makeText(context, "Номер выбран: " + current[0], android.widget.Toast.LENGTH_SHORT).show();
        });

        BottomSheet.Builder b = new BottomSheet.Builder(context);
        android.widget.ScrollView scroll = new android.widget.ScrollView(context);
        scroll.addView(root);
        b.setCustomView(scroll);
        ref[0] = b.create();
        ref[0].setOnDismissListener(d -> roll.cancel());
        try { ref[0].fixNavigationBar(Theme.getColor(Theme.key_windowBackgroundWhite)); } catch (Throwable ignore) {}
        ref[0].show();
    }

    private static TextView rollerButton(Context context, String text, boolean filled) {
        TextView t = new TextView(context);
        t.setText(text);
        t.setGravity(Gravity.CENTER);
        t.setTextSize(15);
        t.setTypeface(AndroidUtilities.bold());
        android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
        bg.setCornerRadius(AndroidUtilities.dp(13));
        if (filled) {
            bg.setColor(Theme.getColor(Theme.key_featuredStickers_addButton));
            t.setTextColor(0xffffffff);
        } else {
            bg.setColor(Theme.multAlpha(Theme.getColor(Theme.key_windowBackgroundWhiteBlackText), 0.08f));
            t.setTextColor(Theme.getColor(Theme.key_windowBackgroundWhiteBlackText));
        }
        t.setBackground(bg);
        return t;
    }

    public static void showStickerSize(Context context) {
        final int textColor = Theme.getColor(Theme.key_windowBackgroundWhiteBlackText);
        final int accent = Theme.getColor(Theme.key_featuredStickers_addButton);
        LinearLayout root = new LinearLayout(context);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(AndroidUtilities.dp(10), AndroidUtilities.dp(8), AndroidUtilities.dp(10), AndroidUtilities.dp(10));
        final BottomSheet[] ref = new BottomSheet[1];

        String[] names = {"Обычный (100%)", "Поменьше (85%)", "Маленький (70%)", "Крошечный (55%)"};
        float[] vals = {1f, 0.85f, 0.7f, 0.55f};
        float cur = PrizmaConfig.stickerScale();
        for (int i = 0; i < names.length; i++) {
            final float v = vals[i];
            boolean sel = Math.abs(cur - v) < 0.02f;
            root.addView(actionRow(context, sel ? accent : textColor, Theme.getColor(Theme.key_windowBackgroundWhiteGrayText),
                    names[i] + (sel ? "  ✓" : ""), "", () -> {
                        PrizmaConfig.setStickerScale(v);
                        if (ref[0] != null) ref[0].dismiss();
                        android.widget.Toast.makeText(context, "Размер стикеров изменён (применится при открытии чата)", android.widget.Toast.LENGTH_SHORT).show();
                    }));
        }
        BottomSheet.Builder b = new BottomSheet.Builder(context);
        b.setCustomView(root);
        ref[0] = b.create();
        try { ref[0].fixNavigationBar(Theme.getColor(Theme.key_windowBackgroundWhite)); } catch (Throwable ignore) {}
        ref[0].show();
    }

    public static void showBubbleShape(Context context) {
        final int textColor = Theme.getColor(Theme.key_windowBackgroundWhiteBlackText);
        final int accent = Theme.getColor(Theme.key_featuredStickers_addButton);
        LinearLayout root = new LinearLayout(context);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(AndroidUtilities.dp(10), AndroidUtilities.dp(8), AndroidUtilities.dp(10), AndroidUtilities.dp(10));
        final BottomSheet[] ref = new BottomSheet[1];

        String[] names = {"Острые", "Средние", "Скруглённые", "Круглые"};
        int[] vals = {3, 8, 13, 17};
        int cur = org.telegram.messenger.SharedConfig.bubbleRadius;
        for (int i = 0; i < names.length; i++) {
            final int v = vals[i];
            boolean sel = Math.abs(cur - v) <= 2;
            root.addView(actionRow(context, sel ? accent : textColor, Theme.getColor(Theme.key_windowBackgroundWhiteGrayText),
                    names[i] + " (" + v + ")" + (sel ? "  ✓" : ""), "", () -> {
                        org.telegram.messenger.SharedConfig.bubbleRadius = v;
                        try {
                            org.telegram.messenger.ApplicationLoader.applicationContext
                                    .getSharedPreferences("mainconfig", Context.MODE_PRIVATE)
                                    .edit().putInt("bubbleRadius", v).apply();
                        } catch (Throwable ignore) {}
                        try { Theme.createCommonMessageResources(); } catch (Throwable ignore) {}
                        if (ref[0] != null) ref[0].dismiss();
                        android.widget.Toast.makeText(context, "Форма пузырей изменена (применится при открытии чата)", android.widget.Toast.LENGTH_SHORT).show();
                    }));
        }
        BottomSheet.Builder b = new BottomSheet.Builder(context);
        b.setCustomView(root);
        ref[0] = b.create();
        try { ref[0].fixNavigationBar(Theme.getColor(Theme.key_windowBackgroundWhite)); } catch (Throwable ignore) {}
        ref[0].show();
    }

    public static void showEmojiSize(Context context) {
        final int textColor = Theme.getColor(Theme.key_windowBackgroundWhiteBlackText);
        final int accent = Theme.getColor(Theme.key_featuredStickers_addButton);
        LinearLayout root = new LinearLayout(context);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(AndroidUtilities.dp(10), AndroidUtilities.dp(8), AndroidUtilities.dp(10), AndroidUtilities.dp(10));
        final BottomSheet[] ref = new BottomSheet[1];

        String[] names = {"Обычный (100%)", "Поменьше (75%)", "Маленький (55%)", "Крошечный (40%)"};
        float[] vals = {1f, 0.75f, 0.55f, 0.4f};
        float cur = PrizmaConfig.emojiScale();
        for (int i = 0; i < names.length; i++) {
            final float v = vals[i];
            boolean sel = Math.abs(cur - v) < 0.02f;
            root.addView(actionRow(context, sel ? accent : textColor, Theme.getColor(Theme.key_windowBackgroundWhiteGrayText),
                    names[i] + (sel ? "  ✓" : ""), "", () -> {
                        PrizmaConfig.setEmojiScale(v);
                        try { Theme.createCommonMessageResources(); } catch (Throwable ignore) {}
                        try {
                            org.telegram.messenger.NotificationCenter.getGlobalInstance().postNotificationName(
                                    org.telegram.messenger.NotificationCenter.emojiLoaded);
                        } catch (Throwable ignore) {}
                        if (ref[0] != null) ref[0].dismiss();
                        android.widget.Toast.makeText(context, "Размер эмодзи сохранён. Перезапусти приложение, чтобы применить ко всем чатам", android.widget.Toast.LENGTH_LONG).show();
                    }));
        }
        BottomSheet.Builder b = new BottomSheet.Builder(context);
        b.setCustomView(root);
        ref[0] = b.create();
        try { ref[0].fixNavigationBar(Theme.getColor(Theme.key_windowBackgroundWhite)); } catch (Throwable ignore) {}
        ref[0].show();
    }

    private static LinearLayout actionRow(Context context, int textColor, int grayColor,
                                          String name, String desc, Runnable onClick) {
        LinearLayout row = new LinearLayout(context);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(0, AndroidUtilities.dp(10), 0, AndroidUtilities.dp(10));

        LinearLayout texts = new LinearLayout(context);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView n = new TextView(context);
        n.setText(name);
        n.setTextColor(textColor);
        n.setTextSize(15);
        texts.addView(n);
        TextView d = new TextView(context);
        d.setText(desc);
        d.setTextColor(grayColor);
        d.setTextSize(12);
        texts.addView(d, LayoutHelper.createLinear(LayoutHelper.WRAP_CONTENT, LayoutHelper.WRAP_CONTENT, 0, 2, 0, 0));
        row.addView(texts, LayoutHelper.createLinear(0, LayoutHelper.WRAP_CONTENT, 1f, Gravity.CENTER_VERTICAL));

        row.setOnClickListener(v -> onClick.run());
        return row;
    }
}

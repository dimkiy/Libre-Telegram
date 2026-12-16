package org.telegram.ui;

import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.view.View;
import android.widget.*;
import androidx.dynamicanimation.animation.DynamicAnimation;
import org.telegram.messenger.PrizmaConfig;
import org.telegram.ui.ActionBar.BaseFragment;
import org.telegram.ui.ActionBar.Theme;
import org.telegram.ui.Components.PrizmaGlassBar;
import org.telegram.ui.Components.PrizmaGlassFrame;
import org.telegram.ui.Components.PrizmaMotion;
import static org.telegram.messenger.AndroidUtilities.dp;

public final class LibreCommunityActivity extends BaseFragment {
    private static final String PREFIX = "libre-music-v1/";
    private static final String[] EFFECTS = {"Рябь", "Капли", "Удар цветом", "Пульс краёв"};
    private LinearLayout body, gallery;
    private TextView cloudState;
    private boolean loading;
    private int generation;
    private PrizmaGlassFrame glass;
    private TextView status, undo;
    private String previous;
    private int accent, ink, paper;

    private String current() {
        return (PrizmaConfig.playerRipple() ? "1" : "0") + (PrizmaConfig.playerDrops() ? "1" : "0")
                + (PrizmaConfig.playerChroma() ? "1" : "0") + (PrizmaConfig.playerEdges() ? "1" : "0");
    }

    private String describe(String bits) {
        StringBuilder result = new StringBuilder();
        for (int i = 0; i < EFFECTS.length; i++) {
            if (bits.charAt(i) == '0') continue;
            if (result.length() > 0) result.append(" · ");
            result.append(EFFECTS[i]);
        }
        return result.length() == 0 ? "Без эффектов" : result.toString();
    }

    private TextView row(String label, boolean button) {
        TextView v = new TextView(body.getContext());
        v.setText(label);
        v.setTextSize(button ? 16 : 14);
        v.setTextColor(button ? ink : accent);
        v.setPadding(dp(16), dp(14), dp(16), dp(14));
        if (button) {
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(paper);
            bg.setCornerRadius(dp(18));
            v.setBackground(bg);
            v.setMinHeight(dp(52));
            PrizmaMotion.pressable(v);
        }
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.bottomMargin = dp(6);
        body.addView(v, lp);
        PrizmaMotion.appear(v, Math.min(6, body.getChildCount()-1), 10);
        return v;
    }

    private void apply(String bits, boolean restore) {
        previous = restore ? null : current();
        PrizmaConfig.applyMusicStyle(bits);
        refresh();
        if (PrizmaMotion.lively()) {
            PrizmaMotion.pop(status);
            PrizmaMotion.kick(status, DynamicAnimation.TRANSLATION_X, 0, dp(85), PrizmaMotion.SETTLE);
            if (!restore) PrizmaMotion.popIn(undo, .94f);
        }
    }

    private void refresh() {
        status.setText("Сейчас включено\n" + describe(current()));
        undo.setVisibility(previous == null ? View.GONE : View.VISIBLE);
    }

    private void cloud(String method) {
        if (loading) return;
        final int ticket = generation;
        loading = true;
        cloudState.setText("Связь с Libre Cloud…");
        org.json.JSONObject payload = null;
        if ("PUT".equals(method)) {
            payload = new org.json.JSONObject();
            try { payload.put("bits", current()); } catch (org.json.JSONException impossible) { loading = false; return; }
        }
        org.telegram.messenger.PrizmaCloud.call(currentAccount, method, "/v1/community/music", payload, response -> {
            if (ticket != generation || getParentActivity() == null) return;
            loading = false;
            if (response == null || response.code != 200 || response.body == null) {
                cloudState.setText(response != null && response.code == 404 ? "Обновление каталога ещё не установлено на сервере" :
                        "Каталог недоступен. Проверь соединение и вход в Libre Cloud.");
                return;
            }
            try {
                org.json.JSONObject data = new org.json.JSONObject(response.body);
                org.json.JSONArray items = data.getJSONArray("items");
                gallery.removeAllViews();
                LinearLayout original = body;
                body = gallery;
                try {
                    if (data.optBoolean("mine")) row("Снять мою публикацию",true).setOnClickListener(v ->
                        new android.app.AlertDialog.Builder(v.getContext()).setTitle("Убрать из каталога?")
                            .setNegativeButton("Отмена",null).setPositiveButton("Убрать",(d,i) -> cloud("DELETE")).show());
                    for (int i=0; i<Math.min(16,items.length()); i++) {
                        String bits = items.optString(i);
                        if (!bits.matches("[01]{4}")) continue;
                        preset("Набор " + bits, bits);
                    }
                } finally { body = original; }
                cloudState.setText(items.length()==0 ? "Пока нет публикаций" : "Наборы сообщества · нажми для применения");
                if (PrizmaMotion.lively()) PrizmaMotion.popIn(cloudState, .95f);
            } catch (org.json.JSONException e) { cloudState.setText("Не удалось прочитать каталог"); }
        });
    }

    private void preset(String name, String bits) {
        row(name + "\n" + describe(bits), true).setOnClickListener(v -> apply(bits, false));
    }

    @Override public View createView(Context c) {
        actionBar.setAddToContainer(false);
        accent = getThemedColor(Theme.key_windowBackgroundWhiteBlueText);
        ink = getThemedColor(Theme.key_windowBackgroundWhiteBlackText);
        paper = getThemedColor(Theme.key_windowBackgroundWhite);
        PrizmaGlassFrame frame = glass = new PrizmaGlassFrame(c);
        generation++;
        loading = false;
        int base = getThemedColor(Theme.key_windowBackgroundGray);
        frame.setBackgroundColor(base);
        frame.setBaseColor(base);
        ScrollView scroll = new ScrollView(c);
        scroll.setOverScrollMode(View.OVER_SCROLL_NEVER);
        scroll.setVerticalScrollBarEnabled(false);
        body = new LinearLayout(c);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(14), PrizmaGlassBar.height()+dp(6), dp(14), dp(100));
        scroll.addView(body);
        frame.addView(scroll, new FrameLayout.LayoutParams(-1,-1));
        new PrizmaGlassBar(c, frame, "Эффекты плеера", this::finishFragment).follow(scroll);
        status = row("", false);
        glass.addPane(status, dp(18), true);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        undo = row("Вернуть прежние эффекты", true);
        undo.setOnClickListener(v -> { if (previous != null) apply(previous, true); });
        refresh();

        cloudState = row("Каталог сообщества\nПодключение к Libre Cloud только по запросу", false);
        row("Смотреть работы участников", true).setOnClickListener(v -> cloud("GET"));
        gallery = new LinearLayout(c);
        gallery.setOrientation(LinearLayout.VERTICAL);
        body.addView(gallery);
        row("Опубликовать мои эффекты", true).setOnClickListener(v ->
            new android.app.AlertDialog.Builder(c).setTitle("Открытая публикация")
            .setMessage(describe(current()) + "\n\nВсе увидят только набор эффектов. Libre Cloud свяжет его с твоим аккаунтом. Новая публикация заменит прежнюю.")
            .setNegativeButton("Отмена", null).setPositiveButton("Опубликовать", (d,i) -> cloud("PUT")).show());
        row("От команды Libre  /  Плеер\nНажми, чтобы применить на этом устройстве", false);
        preset("Тихий дождь", "1100");
        preset("Неоновый ритм", "0011");
        preset("Прилив", "1001");
        preset("Тишина", "0000");
        row("Обмен оформлениями", false);
        row("Поделиться своими эффектами", true).setOnClickListener(v -> {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, PREFIX + current());
            c.startActivity(Intent.createChooser(send, "Поделиться оформлением"));
        });
        EditText field = new EditText(c);
        field.setHint("Вставь код оформления");
        field.setSingleLine();
        field.setTextColor(ink);
        field.setHintTextColor(getThemedColor(Theme.key_windowBackgroundWhiteGrayText));
        field.setMinHeight(dp(52));
        body.addView(field);
        TextView preview = row("Проверить код", true);
        preview.setOnClickListener(v -> {
            String code = field.getText().toString().trim();
            if (!code.matches(PREFIX + "[01]{4}")) {
                field.setError("Пример кода — " + PREFIX + "1100");
                if (PrizmaMotion.lively()) PrizmaMotion.shake(field, 1);
                return;
            }
            String bits = code.substring(PREFIX.length());
            new android.app.AlertDialog.Builder(c).setTitle("Эффекты плеера")
                    .setMessage(describe(bits)).setNegativeButton("Отмена", null)
                    .setPositiveButton("Применить", (dialog, which) -> apply(bits, false)).show();
        });
        row("Для авторов\nПредложи изменения через Pull Request. После проверки команда сможет включить их в обновление.", false);
        row("Открыть проект на GitHub  ↗", true).setOnClickListener(v -> {
            try {
                c.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/dimkiy/Libre-Telegram")));
            } catch (android.content.ActivityNotFoundException e) {
                Toast.makeText(c, "Браузер не найден", Toast.LENGTH_SHORT).show();
            }
        });
        return fragmentView = frame;
    }

    @Override public void onResume() {
        super.onResume();
        if (status != null) refresh();
    }
}

package org.telegram.ui;

import android.content.Context;
import android.view.View;
import android.widget.*;
import android.graphics.drawable.GradientDrawable;
import org.telegram.messenger.*;
import org.telegram.ui.ActionBar.BaseFragment;
import org.telegram.ui.ActionBar.Theme;
import org.telegram.ui.Components.PrizmaGlassBar;
import org.telegram.ui.Components.PrizmaGlassFrame;
import org.telegram.ui.Components.PrizmaMotion;
import static org.telegram.messenger.AndroidUtilities.dp;

public final class LibreShieldActivity extends BaseFragment {
    private LinearLayout body;
    private TextView summary;
    private interface Change { void set(boolean on); }

    private void heading(String label) {
        TextView v = new TextView(body.getContext());
        v.setText(label);
        v.setTextSize(15);
        v.setTextColor(getThemedColor(Theme.key_windowBackgroundWhiteBlueText));
        v.setPadding(dp(12), dp(20), dp(12), dp(10));
        body.addView(v);
    }

    private void option(String label, boolean enabled, Change setter) {
        Switch v = new Switch(body.getContext());
        v.setText(label);
        v.setSwitchPadding(dp(14));
        v.setTextSize(15);
        v.setTextColor(getThemedColor(Theme.key_windowBackgroundWhiteBlackText));
        v.setChecked(enabled);
        v.setMinHeight(dp(50));
        v.setPadding(dp(16), dp(9), dp(14), dp(9));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(18));
        bg.setColor(getThemedColor(Theme.key_windowBackgroundWhite));
        v.setBackground(bg);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1,-2);
        lp.bottomMargin = dp(4);
        body.addView(v,lp);
        v.setOnCheckedChangeListener((button,on) -> {
            setter.set(on);
            update();
            if (PrizmaMotion.lively()) PrizmaMotion.pop(button);
        });
        PrizmaMotion.appear(v,Math.min(6,body.getChildCount()),12);
    }

    private void update() {
        summary.setText((PrizmaConfig.streamer() ? "Маскировка включена" : "Обычный экран")
                + "\n" + (PrizmaConfig.widgetNetwork() ? "Виджеты могут выходить в сеть" : "Фоновое обновление виджетов выключено"));
    }

    @Override public View createView(Context c) {
        actionBar.setAddToContainer(false);
        PrizmaGlassFrame frame = new PrizmaGlassFrame(c);
        int base = getThemedColor(Theme.key_windowBackgroundGray);
        frame.setBaseColor(base);
        frame.setBackgroundColor(base);
        ScrollView scroll = new ScrollView(c);
        scroll.setOverScrollMode(View.OVER_SCROLL_NEVER);
        scroll.setVerticalScrollBarEnabled(false);
        body = new LinearLayout(c);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(14),PrizmaGlassBar.height()+dp(12),dp(14),dp(100));
        scroll.addView(body);
        frame.addView(scroll,new FrameLayout.LayoutParams(-1,-1));
        new PrizmaGlassBar(c,frame,"Libre Shield",this::finishFragment).follow(scroll);
        summary = new TextView(c);
        summary.setTextSize(15);
        summary.setTextColor(getThemedColor(Theme.key_windowBackgroundWhiteBlackText));
        summary.setPadding(dp(14),dp(12),dp(14),dp(12));
        body.addView(summary);
        frame.addPane(summary,dp(22),true);
        update();
        heading("На этом устройстве");
        option("Скрывать данные в списке чатов", PrizmaConfig.streamer(), on -> {
            PrizmaConfig.setStreamer(on);
            NotificationCenter.getInstance(currentAccount).postNotificationName(NotificationCenter.updateInterfaces, MessagesController.UPDATE_MASK_ALL);
        });
        option("Скрывать текст уведомлений", PrizmaConfig.privateAlerts(), PrizmaConfig::setPrivateAlerts);
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            option("Скрывать экран в недавних",PrizmaConfig.privateRecents(),on -> {
                PrizmaConfig.setPrivateRecents(on);
                if (getParentActivity()!=null) getParentActivity().setRecentsScreenshotEnabled(!on);
            });
        }
        option("Убирать GPS из отправляемых фото",PrizmaConfig.stripExif(),PrizmaConfig::setStripExif);
        option("Убирать рекламные метки из ссылок",PrizmaConfig.cleanLinks(),PrizmaConfig::setCleanLinks);
        heading("Локальная история · отключение сохраняет старые записи");
        long uid = UserConfig.getInstance(currentAccount).getClientUserId();
        option("Итоги музыки этого аккаунта",PrizmaConfig.listeningEnabled(uid),on -> PrizmaConfig.setListeningEnabled(uid,on));
        option("Хранить правки и удалённые сообщения",PrizmaConfig.keepHistory(),PrizmaConfig::setKeepHistory);
        option("Хранить чаты после исключения",PrizmaConfig.keepBanned(),PrizmaConfig::setKeepBanned);
        TextView clear = new TextView(c);
        clear.setText("Очистить историю прослушивания");
        clear.setTextColor(getThemedColor(Theme.key_windowBackgroundWhiteBlueText));
        clear.setTextSize(15);
        clear.setMinHeight(dp(48));
        clear.setGravity(android.view.Gravity.CENTER_VERTICAL);
        clear.setPadding(dp(14), dp(8), dp(14), dp(8));
        clear.setOnClickListener(v -> new android.app.AlertDialog.Builder(c)
                .setTitle("Удалить итоги музыки?")
                .setMessage("Все периоды этого аккаунта будут удалены с устройства. Если сбор включён, он начнётся заново.")
                .setNegativeButton("Отмена",null)
                .setPositiveButton("Удалить",(dialog,which)->{
                    clear.setEnabled(false);
                    PrizmaListening.clearHistory(uid,ok->{
                        clear.setEnabled(true);
                        if(clear.isAttachedToWindow()) Toast.makeText(c,ok?"История очищена":"Не удалось очистить историю",Toast.LENGTH_SHORT).show();
                    });
                }).show());
        PrizmaMotion.pressable(clear);
        body.addView(clear);
        heading("Виджеты и движение");
        option("Оставлять виджеты при прокрутке",PrizmaConfig.widgetPinned(),PrizmaConfig::setWidgetPinned);
        option("Обновлять погоду и курсы в сети",PrizmaConfig.widgetNetwork(),PrizmaConfig::setWidgetNetwork);
        option("Уменьшить движение Libre",PrizmaConfig.quietMotion(),PrizmaConfig::setQuietMotion);
        heading("Для обновления виджетов выбранные города и валюты отправляются в Open-Meteo, CoinGecko и open.er-api.com. Эти сервисы видят IP.");
        return fragmentView = frame;
    }
}

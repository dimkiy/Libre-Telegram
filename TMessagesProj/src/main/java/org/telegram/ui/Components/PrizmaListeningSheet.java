package org.telegram.ui.Components;

import android.content.Context;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.telegram.messenger.AndroidUtilities;
import org.telegram.messenger.PrizmaListening;
import org.telegram.messenger.UserConfig;
import org.telegram.ui.ActionBar.BottomSheet;
import org.telegram.ui.ActionBar.Theme;
import java.util.ArrayList;
import java.util.Calendar;
import static org.telegram.messenger.AndroidUtilities.dp;

public final class PrizmaListeningSheet {
    private final Context ctx;
    private final long user;
    private final LinearLayout body;
    private final TextView[] tabs = new TextView[3];
    private final int ink = Theme.getColor(Theme.key_windowBackgroundWhiteBlackText);
    private final int muted = Theme.getColor(Theme.key_windowBackgroundWhiteGrayText);
    private final int accent = Theme.getColor(Theme.key_windowBackgroundWhiteBlueText);
    private int generation;

    public static void show(Context context, int account) {
        new PrizmaListeningSheet(context, UserConfig.getInstance(account).getClientUserId());
    }

    private PrizmaListeningSheet(Context context, long uid) {
        ctx = context;
        user = uid;
        LinearLayout page = column();
        page.setPadding(dp(20),dp(10),dp(20),dp(24));
        page.addView(label("Моя музыка",25,ink,true));
        LinearLayout row = new LinearLayout(ctx);
        row.setBackground(round(Theme.multAlpha(ink,.06f),20));
        String[] periods = {"Месяц", String.valueOf(Calendar.getInstance().get(Calendar.YEAR)), "Всё время"};
        for(int i=0;i<3;i++) {
            int index=i;
            TextView tab = tabs[i] = label(periods[i],14,ink,true);
            tab.setGravity(Gravity.CENTER);
            tab.setOnClickListener(v -> select(index));
            PrizmaMotion.pressable(tab);
            row.addView(tab,new LinearLayout.LayoutParams(0,dp(40),1f));
        }
        page.addView(row,LayoutHelper.createLinear(-1,-2,0,14,0,16));
        body = column();
        ScrollView scroll = new ScrollView(ctx);
        scroll.addView(body);
        page.addView(scroll,new LinearLayout.LayoutParams(-1,Math.min(dp(490), (int)(AndroidUtilities.displaySize.y*.57f))));
        new BottomSheet.Builder(ctx,false).setCustomView(page).show();
        select(1);
    }

    private LinearLayout column() {
        LinearLayout v=new LinearLayout(ctx);
        v.setOrientation(LinearLayout.VERTICAL);
        return v;
    }

    private GradientDrawable round(int color,int radius) {
        GradientDrawable d=new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radius));
        return d;
    }

    private TextView label(String text,int size,int color,boolean bold) {
        TextView t=new TextView(ctx);
        t.setText(text);
        t.setTextSize(size);
        t.setTextColor(color);
        if(bold) t.setTypeface(AndroidUtilities.bold());
        return t;
    }

    private void select(int period) {
        int token=++generation;
        for(int i=0;i<3;i++) {
            tabs[i].setSelected(i==period);
            tabs[i].setBackground(i==period ? round(Theme.multAlpha(accent,.17f),20) : null);
            tabs[i].setTextColor(i==period ? accent : ink);
        }
        PrizmaListening.load(user,period,r -> {
            if(token!=generation) return;
            body.removeAllViews();
            ((ScrollView)body.getParent()).scrollTo(0,0);
            if(r.failed) {
                body.addView(label("Не удалось прочитать статистику",16,muted,false));
                return;
            }
            LinearLayout hero=column();
            hero.setBackground(round(0xff182638,22));
            hero.setPadding(dp(18),dp(16),dp(18),dp(18));
            hero.addView(label("Время с музыкой",14,0xffb6cadc,false));
            hero.addView(label(time(r.ms),32,0xffffffff,true));
            LinearLayout graph=new LinearLayout(ctx);
            String[] names={"Пн","Вт","Ср","Чт","Пт","Сб","Вс"};
            long max=1;
            for(long v:r.week) max=Math.max(max,v);
            for(int i=0;i<7;i++) {
                LinearLayout bar=column();
                bar.setGravity(Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);
                View fill=new View(ctx);
                fill.setBackground(round(r.week[i]==0 ? 0xff415264 : r.week[i]==max ? 0xff91ebd5 : 0xff739dc4,6));
                bar.addView(fill,dp(16),dp(4+54f*r.week[i]/max));
                TextView day=label(names[i],12,0xffd0deec,false);
                day.setPadding(0,dp(6),0,0);
                bar.addView(day);
                bar.setContentDescription(names[i]+" "+time(r.week[i]));
                bar.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
                graph.addView(bar,new LinearLayout.LayoutParams(0,dp(94),1f));
            }
            hero.addView(graph);
            body.addView(hero,LayoutHelper.createLinear(-1,-2));
            body.addView(label("Прослушиваний  "+r.plays+"     •     Разных треков  "+r.unique,15,ink,true),LayoutHelper.createLinear(-1,-2,0,16,0,6));
            body.addView(label("Дней с музыкой  "+r.days,14,muted,false));
            if(r.plays==0) body.addView(label("Включите музыку в Libre. Здесь появятся любимые треки и исполнители.",16,ink,false),LayoutHelper.createLinear(-1,-2,0,20,0,0));
            top("Любимые треки",r.tracks,false);
            top("Исполнители",r.artists,true);
            body.addView(label("Прослушивание засчитывается после 30 секунд или половины короткого трека. Статистика хранится только на этом устройстве.",13,muted,false),LayoutHelper.createLinear(-1,-2,0,18,0,10));
            body.setAlpha(.65f);
            body.animate().alpha(1f).setDuration(180).start();
        });
    }

    private String time(long ms) {
        long min=ms/60000;
        return min==0 ? ms/1000+" сек" : (min>=60 ? min/60+" ч " : "")+min%60+" мин";
    }

    private void top(String heading, ArrayList<String[]> entries,boolean artist) {
        if(entries.isEmpty()) return;
        body.addView(label(heading,19,ink,true),LayoutHelper.createLinear(-1,-2,0,20,0,6));
        int rank=0;
        for(String[] item:entries) {
            LinearLayout line=new LinearLayout(ctx);
            line.setGravity(Gravity.CENTER_VERTICAL);
            line.addView(label(String.valueOf(++rank),16,accent,true),dp(30),-2);
            LinearLayout info=column();
            TextView name=label(artist ? item[0] : item[1],16,ink,true);
            name.setSingleLine();
            name.setEllipsize(TextUtils.TruncateAt.END);
            info.addView(name);
            if(!artist) {
                TextView sub=label(item[0],13,muted,false);
                sub.setSingleLine();
                sub.setEllipsize(TextUtils.TruncateAt.END);
                info.addView(sub);
            }
            line.addView(info,new LinearLayout.LayoutParams(0,-2,1f));
            line.addView(label("  "+item[2]+" ×",15,muted,false));
            line.setMinimumHeight(dp(54));
            body.addView(line);
        }
    }
}

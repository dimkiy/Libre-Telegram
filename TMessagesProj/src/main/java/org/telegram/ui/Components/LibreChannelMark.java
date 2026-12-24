package org.telegram.ui.Components;

import android.graphics.*;
import android.graphics.drawable.Drawable;
import org.telegram.tgnet.TLRPC;
import static org.telegram.messenger.AndroidUtilities.dp;

/** Libre editorial marks, independent of Telegram verification and of usernames. */
public final class LibreChannelMark extends Drawable {
    public static int kind(TLRPC.Chat chat) {
        if (chat == null || chat.fake || chat.scam || !chat.broadcast) return 0;
        if (chat.id == 4427162693L) return 1;
        return chat.id == 6099688403L ? 2 : 0;
    }
    public static String label(int kind) {
        return kind == 1 ? "Официальный канал Libre" : "Энтузиаст Libre · автор плагинов";
    }
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path check = new Path();
    private final int color;
    private int opacity = 255;
    public LibreChannelMark(int kind) {
        color = kind==1 ? 0xff008676 : 0xff8352db;
        check.moveTo(5,10);
        check.lineTo(8.5f,13.5f);
        check.lineTo(15,6.5f);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
    }
    @Override public int getIntrinsicWidth(){return dp(18);}
    @Override public int getIntrinsicHeight(){return dp(18);}
    @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
    @Override public void setAlpha(int alpha){opacity=alpha; invalidateSelf();}
    @Override public void setColorFilter(ColorFilter f){}
    @Override public void draw(Canvas c){
        Rect r=getBounds();
        c.save();
        c.translate(r.left,r.top);
        c.scale(r.width()/20f,r.height()/20f);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);
        paint.setAlpha(opacity);
        c.drawRoundRect(0,0,20,20,6,6,paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(2.4f);
        paint.setColor(Color.WHITE);
        paint.setAlpha(opacity);
        c.drawPath(check,paint);
        c.restore();
    }
}

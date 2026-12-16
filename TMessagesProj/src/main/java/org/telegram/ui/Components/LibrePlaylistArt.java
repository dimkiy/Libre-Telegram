package org.telegram.ui.Components;

import android.content.Context;
import android.graphics.*;
import android.view.View;

final class LibrePlaylistArt extends View {
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path heart=new Path();
    private final Shader bg=new LinearGradient(0,0,100,100,new int[]{0xff4532aa,0xffa63ad4,0xffff8287},null,Shader.TileMode.CLAMP);
    private final Shader glow=new RadialGradient(22,7,76,0xb57cadff,0x007cadff,Shader.TileMode.CLAMP);
    LibrePlaylistArt(Context context) {
        super(context);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        heart.moveTo(50,75);
        heart.cubicTo(45,71,21,56,21,40);
        heart.cubicTo(21,23,41,19,50,34);
        heart.cubicTo(59,19,79,23,79,40);
        heart.cubicTo(79,56,55,71,50,75);
        heart.close();
    }
    @Override protected void onDraw(Canvas c){
        c.save();
        c.scale(getWidth()/100f,getHeight()/100f);
        paint.setShader(bg);
        c.drawRoundRect(0,0,100,100,21,21,paint);
        paint.setShader(glow);
        c.drawRoundRect(0,0,100,100,21,21,paint);
        paint.setShader(null);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(.75f);
        paint.setColor(0x28ffffff);
        for(int i=0;i<6;i++) c.drawCircle(50,49,32+i*3.25f,paint);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0xffffffff);
        c.drawPath(heart,paint);
        c.restore();
    }
}

package org.telegram.messenger;

import java.util.ArrayList;
import java.util.Locale;

/** Bounded line language. No reflection, loops, URLs, input fields or host object access. */
public final class LibreScript {

    public static final class Op {
        public final String kind, label;
        public final int arg;
        Op(String k, int n, String l) { kind=k; arg=n; label=l; }
        public int run(int n) {
            long result;
            switch(kind) {
                case "set": result=arg; break;
                case "add": result=(long)n+arg; break;
                case "mul": result=(long)n*arg; break;
                case "div": result=n/arg; break;
                default: return n;
            }
            return (int)Math.max(-999999,Math.min(999999,result));
        }
    }
    public final ArrayList<Op> ops = new ArrayList<>();
    public String title;
    public int color = 0xff4875ce;
    public final String source;
    public LibreScript(String input) {
        if (input==null || input.length()>2048) throw new IllegalArgumentException("Максимум 2048 символов");
        source=input.replace("\r\n","\n").trim();
        String[] lines=source.split("\n");
        if (lines.length<3 || lines.length>32 || !lines[0].equals("libre 1"))
            throw new IllegalArgumentException("Нужны libre 1, название и команды. До 32 строк");
        for(int i=1;i<lines.length;i++){
            String line=lines[i].trim();
            if (line.isEmpty()) continue;
            if (line.length()>128 || line.matches(".*[\\p{Cc}\\p{Cf}].*")) throw error(i);
            if (i==1 && line.startsWith("name ") && line.length()<=45) title=line.substring(5).trim();
            else if(line.matches("color #[0-9a-fA-F]{6}")) color=0xff000000|Integer.parseInt(line.substring(7),16);
            else if(line.startsWith("text ")) ops.add(new Op("text",0,line.substring(5)));
            else if(line.equals("clock")) ops.add(new Op("clock",0,""));
            else if(line.matches("bar [1-9][0-9]{0,4}")) ops.add(new Op("bar",Integer.parseInt(line.substring(4)),""));
            else if(line.matches("button (add|set|mul|div) -?[0-9]{1,5} .+")){
                String[] p=line.split(" ",4);
                int n=Integer.parseInt(p[2]);
                if(n==0 && p[1].equals("div")) throw error(i);
                ops.add(new Op(p[1],n,p[3]));
            } else throw error(i);
        }
        if(title==null || title.isEmpty() || ops.isEmpty() || ops.size()>16)
            throw new IllegalArgumentException("Вторая строка — name Название. Добавь от 1 до 16 элементов");
    }
    private static IllegalArgumentException error(int i) {
        return new IllegalArgumentException("Проверь строку " + (i+1));
    }
}
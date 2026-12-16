package org.telegram.messenger;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.SystemClock;
import java.io.File;
import java.util.ArrayList;
import java.util.Calendar;

public final class PrizmaListening {
    private static long owner, position, elapsed, heard, pending;
    private static boolean counted;
    private static String track, artist, title;

    private static File file(long user) {
        return new File(ApplicationLoader.applicationContext.getNoBackupFilesDir(), "listening_" + user + ".db");
    }

    public static synchronized void tick(MessageObject m, long pos, long duration) {
        if (duration <= 0 || pos < 0 || pos > duration || m.getDocument() == null) return;
        long user = UserConfig.getInstance(m.currentAccount).getClientUserId();
        if (!PrizmaConfig.listeningEnabled(user)) return;
        long now = SystemClock.elapsedRealtime();
        long doc = m.getDocument().id;
        String key = doc != 0 ? Long.toString(doc) : m.getDialogId() + "/" + m.getId();
        if (owner != user || !key.equals(track) || (position >= duration * .9 && pos < duration * .1 && pos < 2500)) {
            flush(false);
            owner = user;
            track = key;
            artist = m.getMusicAuthor();
            title = m.getMusicTitle();
            counted = false;
            heard = elapsed = 0;
        }
        long dt = now - elapsed;
        long advance = pos - position;
        if (elapsed != 0 && dt < 250 && advance >= 0 && advance < 1200) return;
        if (elapsed != 0 && dt > 0 && dt <= 5000 && advance > 0 && advance <= dt * 3 + 350) {
            pending += dt;
            heard += dt;
            boolean hit = !counted && heard >= Math.min(30000, duration / 2);
            if (hit || pending >= 15000) flush(hit);
            counted |= hit;
        }
        elapsed = now;
        position = pos;
    }

    static synchronized void forgetSession(long user) {
        if (owner != user) return;
        owner = pending = position = elapsed = heard = 0;
        track = artist = title = null;
        counted = false;
    }

    public static synchronized void clearHistory(long user, Utilities.Callback<Boolean> done) {
        if (user <= 0) { done.run(false); return; }
        forgetSession(user);
        // Serialize with pending writes so a queued flush cannot restore deleted rows.
        PrizmaJobs.disk(() -> {
            boolean ok;
            try {
                File db = file(user);
                if (db.exists()) SQLiteDatabase.deleteDatabase(db);
                ok = !db.exists();
            } catch (RuntimeException ex) {
                ok = false;
            }
            final boolean result = ok;
            AndroidUtilities.runOnUIThread(() -> done.run(result));
        });
    }

    public static synchronized void pause() {
        flush(false);
        elapsed = 0;
    }

    private static void flush(boolean hit) {
        if (pending == 0 || track == null) return;
        final long ms = pending, user = owner, time = System.currentTimeMillis();
        pending = 0;
        final String id = track, a = artist, t = title;
        PrizmaJobs.disk(() -> {
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(time);
            int day = date(c);
            int weekday = (c.get(Calendar.DAY_OF_WEEK) + 5) % 7;
            try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(file(user), null)) {
                db.execSQL("CREATE TABLE IF NOT EXISTS listens(day INTEGER,weekday INTEGER,track TEXT,artist TEXT,title TEXT,ms INTEGER,plays INTEGER, PRIMARY KEY(day,track))");
                db.beginTransaction();
                try {
                    db.execSQL("INSERT OR IGNORE INTO listens VALUES(?,?,?,?,?,0,0)", new Object[]{day,weekday,id,a,t});
                    db.execSQL("UPDATE listens SET ms=ms+?,plays=plays+? WHERE day=? AND track=?",new Object[]{ms,hit?1:0,day,id});
                    db.setTransactionSuccessful();
                } finally { db.endTransaction(); }
            }
        });
    }

    private static int date(Calendar c) {
        return c.get(Calendar.YEAR)*10000 + (c.get(Calendar.MONTH)+1)*100 + c.get(Calendar.DAY_OF_MONTH);
    }

    public static final class Summary {
        public long ms, plays, unique, days;
        public boolean failed;
        public final long[] week = new long[7];
        public final ArrayList<String[]> tracks = new ArrayList<>(), artists = new ArrayList<>();
    }

    public static synchronized void load(long user, int period, Utilities.Callback<Summary> callback) {
        if (owner == user) flush(false);
        PrizmaJobs.disk(() -> {
            Summary r = new Summary();
            int today = date(Calendar.getInstance());
            int start = period == 0 ? today/100*100+1 : period == 1 ? today/10000*10000+101 : 0;
            String[] args = {String.valueOf(start), String.valueOf(today)};
            String filter = " FROM listens WHERE day BETWEEN ? AND ? ";
            if (file(user).exists()) {
                try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file(user).getPath(), null, SQLiteDatabase.OPEN_READONLY)) {
                    try (Cursor c = db.rawQuery("SELECT SUM(ms),SUM(plays),COUNT(DISTINCT CASE WHEN plays>0 THEN track END),COUNT(DISTINCT day)" + filter,args)) {
                        if(c.moveToFirst()) {
                            r.ms=c.getLong(0); r.plays=c.getLong(1); r.unique=c.getLong(2); r.days=c.getLong(3);
                        }
                    }
                    try (Cursor c = db.rawQuery("SELECT weekday,SUM(ms)" + filter + "GROUP BY weekday",args)) {
                        while(c.moveToNext()) r.week[c.getInt(0)] = c.getLong(1);
                    }
                    for (boolean byArtist : new boolean[]{false,true}) {
                        String group = byArtist ? "artist COLLATE NOCASE" : "track";
                        try (Cursor c = db.rawQuery("SELECT artist,title,SUM(plays),SUM(ms)" + filter + "GROUP BY " + group + " HAVING SUM(plays)>0 ORDER BY SUM(plays) DESC,SUM(ms) DESC LIMIT 5",args)) {
                            while(c.moveToNext()) (byArtist?r.artists:r.tracks).add(new String[]{c.getString(0),c.getString(1),c.getString(2)});
                        }
                    }
                } catch (RuntimeException ex) { r.failed=true; }
            }
            AndroidUtilities.runOnUIThread(() -> callback.run(r));
        });
    }
}

package in.nandanam.rent;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;

/** Keeps one alarm set for the next reminder; each firing shows what is due and sets the next. */
public class Reminders extends BroadcastReceiver {
    private static final int IMMUTABLE = 0x04000000; // PendingIntent.FLAG_IMMUTABLE
    private static final String CHANNEL = "rent";

    @Override
    public void onReceive(Context c, Intent i) {
        schedule(c);
    }

    static synchronized void schedule(Context c) {
        SharedPreferences prefs = c.getSharedPreferences("reminders", Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long done = prefs.getLong("done", now);
        long next = Long.MAX_VALUE, newest = now;
        try {
            String json = MainActivity.read(new File(c.getFilesDir(), "reminders.json"));
            JSONArray list = new JSONArray(json.isEmpty() ? "[]" : json);
            for (int n = 0; n < list.length(); n++) {
                JSONObject r = list.getJSONObject(n);
                long at = r.getLong("at");
                if (at > done && at <= now) {
                    // Skip anything more than a day old, e.g. after the phone was off for long.
                    if (now - at < 86400000L) show(c, r.getString("title"), r.getString("text"), r.getString("title").hashCode());
                } else if (at > now) {
                    next = Math.min(next, at);
                }
            }
        } catch (JSONException e) {
            return;
        }
        prefs.edit().putLong("done", newest).apply();
        AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminders.class),
                PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE);
        alarms.cancel(pi);
        if (next != Long.MAX_VALUE) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
    }

    static void show(Context c, String title, String text, int id) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b = new Notification.Builder(c);
        if (Build.VERSION.SDK_INT >= 26) {
            // Channels are newer than the SDK this is compiled against.
            try {
                Class<?> ch = Class.forName("android.app.NotificationChannel");
                Object channel = ch.getConstructor(String.class, CharSequence.class, int.class)
                        .newInstance(CHANNEL, "Rent reminders", 4);
                NotificationManager.class.getMethod("createNotificationChannel", ch).invoke(nm, channel);
                Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, CHANNEL);
            } catch (ReflectiveOperationException e) {
                return;
            }
        }
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), IMMUTABLE);
        b.setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(open).setAutoCancel(true).setDefaults(Notification.DEFAULT_ALL);
        nm.notify(id, b.build());
    }
}

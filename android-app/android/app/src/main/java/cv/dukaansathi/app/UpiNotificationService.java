package cv.dukaansathi.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Keeps payment notifications of UPI apps (Google Pay, PhonePe, Paytm, BHIM...) until the app picks
 * them up. Every other app's notifications are ignored and never stored.
 * Android only runs this after the user turns it on in Settings > Notification access.
 */
public class UpiNotificationService extends NotificationListenerService {

    static final String PREFS = "upi_notify";
    static final String QUEUE = "queue";
    private static final String SEEN = "seen";
    private static final int MAX_QUEUE = 300;
    private static final int MAX_SEEN = 200;

    static final Set<String> UPI_APPS = new HashSet<>(Arrays.asList(
            "com.google.android.apps.nbu.paisa.user",
            "com.phonepe.app",
            "net.one97.paytm",
            "in.org.npci.upiapp",
            "com.dreamplug.androidapp",
            "in.amazon.mShop.android.shopping",
            "com.mobikwik_new"
    ));

    private static final Pattern AMOUNT = Pattern.compile("(₹|rs\\.?|inr)\\s*[0-9]", Pattern.CASE_INSENSITIVE);

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || !UPI_APPS.contains(sbn.getPackageName())) return;
        Notification n = sbn.getNotification();
        if (n == null || n.extras == null) return;
        Bundle e = n.extras;
        String title = str(e.getCharSequence(Notification.EXTRA_TITLE));
        CharSequence big = e.getCharSequence(Notification.EXTRA_BIG_TEXT);
        String text = big != null ? big.toString() : str(e.getCharSequence(Notification.EXTRA_TEXT));
        if (!AMOUNT.matcher(title + " " + text).find()) return;
        save(this, sbn.getPackageName(), title, text, sbn.getPostTime());
    }

    private static String str(CharSequence c) {
        return c == null ? "" : c.toString();
    }

    private static synchronized void save(Context ctx, String pkg, String title, String text, long time) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, MODE_PRIVATE);
        String sig = pkg + "|" + title + "|" + text;
        try {
            // Apps re-post the same notification when it is updated; keep it once.
            JSONArray seen = new JSONArray(p.getString(SEEN, "[]"));
            for (int i = 0; i < seen.length(); i++) if (sig.equals(seen.optString(i))) return;
            seen.put(sig);
            while (seen.length() > MAX_SEEN) seen.remove(0);

            JSONArray q = new JSONArray(p.getString(QUEUE, "[]"));
            JSONObject o = new JSONObject();
            o.put("pkg", pkg);
            o.put("title", title);
            o.put("text", text);
            o.put("time", time);
            q.put(o);
            while (q.length() > MAX_QUEUE) q.remove(0);
            p.edit().putString(QUEUE, q.toString()).putString(SEEN, seen.toString()).apply();
        } catch (JSONException ignored) {
            // a broken store is reset on the next drain
        }
    }

    /** Returns everything waiting and empties the queue. */
    static synchronized JSONArray drain(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, MODE_PRIVATE);
        JSONArray q;
        try {
            q = new JSONArray(p.getString(QUEUE, "[]"));
        } catch (JSONException e) {
            q = new JSONArray();
        }
        p.edit().putString(QUEUE, "[]").apply();
        return q;
    }
}

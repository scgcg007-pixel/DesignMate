package in.nandanam.rent;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final int PICK = 1, SAVE = 2, UNLOCK = 3;
    private WebView web;
    private ValueCallback<Uri[]> pickCallback;
    private byte[] pendingFile;
    private String pendingName;
    private boolean unlocked, unlocking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            // API 24 method, newer than the compile SDK, so no @Override.
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true; // the app never navigates away from its own page
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (pickCallback != null) pickCallback.onReceiveValue(null);
                pickCallback = cb;
                String[] types = p.getAcceptTypes();
                boolean image = types.length > 0 && types[0].startsWith("image");
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(image ? "image/*" : "*/*");
                try {
                    startActivityForResult(Intent.createChooser(i, "Choose file"), PICK);
                } catch (ActivityNotFoundException e) {
                    pickCallback = null;
                    return false;
                }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    private File dataFile() {
        return new File(getFilesDir(), "data.json");
    }

    static String read(File f) {
        if (!f.exists()) return "";
        try (InputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
    }

    /** Write to a temporary file first, so a crash cannot leave half a file. */
    static boolean write(File f, String text) {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(text.getBytes("UTF-8"));
            out.getFD().sync();
        } catch (IOException e) {
            return false;
        }
        return tmp.renameTo(f);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (unlocked || unlocking) return;
        boolean wanted = read(dataFile()).contains("\"lock\":true");
        KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (wanted && km.isKeyguardSecure()) {
            web.setVisibility(View.INVISIBLE);
            unlocking = true;
            startActivityForResult(km.createConfirmDeviceCredentialIntent("Nandanam Rent", "Unlock to continue"), UNLOCK);
        } else {
            unlocked = true;
            web.setVisibility(View.VISIBLE);
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        // Ask again after leaving the app, but not while a picker we opened is on screen.
        if (!unlocking && pickCallback == null && pendingFile == null) unlocked = false;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == UNLOCK) {
            unlocking = false;
            if (result == RESULT_OK) {
                unlocked = true;
                web.setVisibility(View.VISIBLE);
            } else {
                finish();
            }
        } else if (code == PICK && pickCallback != null) {
            Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            pickCallback.onReceiveValue(uri == null ? null : new Uri[]{uri});
            pickCallback = null;
        } else if (code == SAVE) {
            if (result == RESULT_OK && data != null && pendingFile != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    out.write(pendingFile);
                    out.close();
                    if (pendingName.endsWith(".json")) web.evaluateJavascript("window.backupDone()", null);
                    else toast("File saved");
                } catch (IOException e) {
                    toast("Could not save the file");
                }
            }
            pendingFile = null;
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack && window.appBack()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) finish();
            }
        });
    }

    private void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_LONG).show();
    }

    private void open(Intent i) {
        try {
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            toast("No app found for this");
        }
    }

    class Bridge {
        @JavascriptInterface
        public String load() {
            return read(dataFile());
        }

        @JavascriptInterface
        public boolean save(String json) {
            return write(dataFile(), json);
        }

        @JavascriptInterface
        public void setReminders(String json) {
            write(new File(getFilesDir(), "reminders.json"), json);
            Reminders.schedule(MainActivity.this);
        }

        @JavascriptInterface
        public void askNotify() {
            if (Build.VERSION.SDK_INT >= 33) {
                runOnUiThread(new Runnable() {
                    public void run() {
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
                    }
                });
            }
        }

        @JavascriptInterface
        public void testNotify() {
            Reminders.show(MainActivity.this, "Test reminder", "Notifications are working.", 1);
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            final Uri u = Uri.parse(url);
            String scheme = u.getScheme();
            if (!"https".equals(scheme) && !"sms".equals(scheme)) return;
            runOnUiThread(new Runnable() {
                public void run() {
                    open(new Intent(Intent.ACTION_VIEW, u));
                }
            });
        }

        @JavascriptInterface
        public void shareImage(String name, String base64) {
            File dir = new File(getCacheDir(), "share");
            dir.mkdirs();
            File f = new File(dir, new File(name).getName());
            try (FileOutputStream out = new FileOutputStream(f)) {
                out.write(Base64.decode(base64, Base64.DEFAULT));
            } catch (IOException e) {
                return;
            }
            Uri uri = Uri.parse("content://in.nandanam.rent.share/" + Uri.encode(f.getName()));
            final Intent send = new Intent(Intent.ACTION_SEND).setType("image/png")
                    .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(ClipData.newRawUri("receipt", uri));
            runOnUiThread(new Runnable() {
                public void run() {
                    open(Intent.createChooser(send, "Share receipt").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                }
            });
        }

        @JavascriptInterface
        public void saveFile(final String name, final String mime, final String base64) {
            runOnUiThread(new Runnable() {
                public void run() {
                    pendingFile = Base64.decode(base64, Base64.DEFAULT);
                    pendingName = name;
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
                    try {
                        startActivityForResult(i, SAVE);
                    } catch (ActivityNotFoundException e) {
                        pendingFile = null;
                        toast("No app found to save files");
                    }
                }
            });
        }
    }
}

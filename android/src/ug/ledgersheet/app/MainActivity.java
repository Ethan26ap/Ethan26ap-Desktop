package ug.ledgersheet.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.*;
import java.util.zip.*;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends Activity {
    // Never change this address: saved logins and offline data belong to it.
    private static final String HOME = "https://localhost/";
    private static final int SAVE = 1, PICK = 2;
    private final Map<String, byte[]> files = new HashMap<String, byte[]>();
    private final Handler handler = new Handler();
    private WebView web;
    private byte[] pendingSave;
    private ValueCallback<Uri[]> pendingPick;
    private volatile int version = 0;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            loadApp();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.loadUrl(HOME);
        handler.post(updater);
    }

    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[16384];
        for (int n; (n = in.read(buffer)) > 0; ) {
            out.write(buffer, 0, n);
            if (out.size() > 100 * 1024 * 1024) throw new IOException("Too large");
        }
        in.close();
        return out.toByteArray();
    }

    private static Map<String, byte[]> unzip(InputStream in) throws IOException {
        Map<String, byte[]> result = new HashMap<String, byte[]>();
        ZipInputStream zip = new ZipInputStream(in);
        for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
            if (e.isDirectory()) continue;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            for (int n; (n = zip.read(buffer)) > 0; ) out.write(buffer, 0, n);
            result.put("/" + e.getName(), out.toByteArray());
        }
        zip.close();
        return result;
    }

    // A downloaded update is used if there is one, otherwise the copy inside the APK.
    private void loadApp() throws IOException {
        File update = new File(getFilesDir(), "web.zip");
        int builtIn = Integer.parseInt(new String(read(getAssets().open("version.txt")), "UTF-8").trim());
        version = getSharedPreferences("app", 0).getInt("version", 0);
        if (version > builtIn && update.exists()) {
            try {
                files.putAll(unzip(new FileInputStream(update)));
            } catch (IOException e) {
                files.clear();
            }
        }
        if (!files.containsKey("/index.html")) {
            version = builtIn;
            files.putAll(unzip(getAssets().open("web.zip")));
        }
        String bridge = new String(read(getAssets().open("bridge.js")), "UTF-8");
        String index = new String(files.get("/index.html"), "UTF-8");
        files.put("/index.html", index.replaceFirst("<head>",
                java.util.regex.Matcher.quoteReplacement("<head><script>" + bridge + "</script>")).getBytes("UTF-8"));
    }

    private final Runnable updater = new Runnable() {
        public void run() {
            new Thread() {
                public void run() {
                    try {
                        update();
                    } catch (Exception ignored) {
                        // Offline: try again later.
                    }
                }
            }.start();
            handler.postDelayed(this, 60 * 60 * 1000);
        }
    };

    private static byte[] get(String address) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        c.setRequestProperty("User-Agent", "LedgerSheet");
        if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
        return read(c.getInputStream());
    }

    private synchronized void update() throws Exception {
        String repo = new String(read(getAssets().open("repo.txt")), "UTF-8").trim();
        if (repo.length() == 0) return;
        JSONObject release = new JSONObject(new String(
                get("https://api.github.com/repos/" + repo + "/releases/latest"), "UTF-8"));
        int latest = Integer.parseInt(release.getString("tag_name").replace("v", ""));
        if (latest <= version) return;
        JSONArray assets = release.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject a = assets.getJSONObject(i);
            if (!"web.zip".equals(a.getString("name"))) continue;
            byte[] data = get(a.getString("browser_download_url"));
            if (!unzip(new ByteArrayInputStream(data)).containsKey("/index.html")) return;
            File temp = new File(getFilesDir(), "web.zip.tmp");
            FileOutputStream out = new FileOutputStream(temp);
            out.write(data);
            out.close();
            if (temp.renameTo(new File(getFilesDir(), "web.zip"))) {
                getSharedPreferences("app", 0).edit().putInt("version", latest).commit();
                version = latest;
            }
        }
    }

    private static String type(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".jpg")) return "image/jpeg";
        return "application/json";
    }

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!"https".equals(url.getScheme()) || !"localhost".equals(url.getHost())) return null;
            String path = url.getPath();
            if (path.startsWith("/api/")) {
                String body = path.equals("/api/whatsapp/send-salary")
                        ? "{\"configured\":false,\"sent\":0,\"failed\":0,\"results\":[]}"
                        : "{\"error\":\"This feature is not available in the Android app. Please use the online app.\"}";
                WebResourceResponse r = new WebResourceResponse("application/json", "UTF-8",
                        new ByteArrayInputStream(body.getBytes()));
                if (!path.equals("/api/whatsapp/send-salary")) r.setStatusCodeAndReasonPhrase(503, "Unavailable");
                return r;
            }
            if (!files.containsKey(path)) path = "/index.html";
            return new WebResourceResponse(type(path), "UTF-8", new ByteArrayInputStream(files.get(path)));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            if (url.startsWith(HOME)) return false;
            openOutside(url);
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (pendingPick != null) pendingPick.onReceiveValue(null);
            pendingPick = callback;
            try {
                startActivityForResult(params.createIntent(), PICK);
            } catch (Exception e) {
                pendingPick = null;
                return false;
            }
            return true;
        }
    }

    private void openOutside(String url) {
        if (!url.matches("(?i)^(https?|mailto|tel|whatsapp):.*")) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            Toast.makeText(this, "No app can open this link.", Toast.LENGTH_LONG).show();
        }
    }

    private class Bridge {
        @JavascriptInterface
        public void open(final String url) {
            runOnUiThread(new Runnable() {
                public void run() {
                    openOutside(url);
                }
            });
        }

        @JavascriptInterface
        public void print() {
            runOnUiThread(new Runnable() {
                public void run() {
                    PrintManager manager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    manager.print("LedgerSheet", web.createPrintDocumentAdapter("LedgerSheet"),
                            new PrintAttributes.Builder().build());
                }
            });
        }

        @JavascriptInterface
        public void save(final String name, final String mime, final String base64) {
            runOnUiThread(new Runnable() {
                public void run() {
                    pendingSave = Base64.decode(base64, Base64.DEFAULT);
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType(mime.split(";")[0]);
                    intent.putExtra(Intent.EXTRA_TITLE, name);
                    startActivityForResult(intent, SAVE);
                }
            });
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == PICK && pendingPick != null) {
            pendingPick.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            pendingPick = null;
        } else if (request == SAVE && result == RESULT_OK && data != null && pendingSave != null) {
            try {
                OutputStream out = getContentResolver().openOutputStream(data.getData());
                out.write(pendingSave);
                out.close();
                Toast.makeText(this, "File saved", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "The file could not be saved.", Toast.LENGTH_LONG).show();
            }
            pendingSave = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(updater);
        web.destroy();
        super.onDestroy();
    }
}

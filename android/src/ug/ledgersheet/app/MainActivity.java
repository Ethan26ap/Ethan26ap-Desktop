package ug.ledgersheet.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.OnFailureListener;
import com.google.android.gms.tasks.OnSuccessListener;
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
    private static final int SAVE = 1, PICK = 2, RC_WORKSPACE_AUTH = 101;
    private final Map<String, byte[]> files = new HashMap<String, byte[]>();
    private final Handler handler = new Handler();
    private WebView web;
    private byte[] pendingSave;
    private ValueCallback<Uri[]> pendingPick;
    private volatile int version = 0;
    private volatile boolean updating = false;
    private volatile boolean destroyed = false;
    private volatile String lastUpdateTag = "";
    private volatile String pendingGoogleAuthUrl = null;
    private volatile String pendingAuthCallbackId = null;
    private Runnable pendingRestart = null;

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
        handleIncomingIntent(getIntent());
        handler.post(updater);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        if ("ledgersheet".equalsIgnoreCase(data.getScheme()) && "auth-callback".equalsIgnoreCase(data.getHost())) {
            final String fullUrl = data.toString();
            pendingGoogleAuthUrl = fullUrl;
            final String js = "window.__ledgerOnGoogleAuthCallback && window.__ledgerOnGoogleAuthCallback("
                    + JSONObject.quote(fullUrl) + ");";
            runOnUiThread(new Runnable() {
                public void run() {
                    if (!destroyed && web != null) {
                        web.evaluateJavascript(js, null);
                    }
                }
            });
        }
    }

    private static byte[] read(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            for (int n; (n = in.read(buffer)) > 0; ) {
                out.write(buffer, 0, n);
                if (out.size() > 100 * 1024 * 1024) throw new IOException("Downloaded update is too large.");
            }
            return out.toByteArray();
        } finally {
            try {
                in.close();
            } catch (IOException ignored) {
            }
        }
    }

    private static Map<String, byte[]> unzip(InputStream in) throws IOException {
        Map<String, byte[]> result = new HashMap<String, byte[]>();
        ZipInputStream zip = new ZipInputStream(in);
        try {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                if (e.isDirectory()) continue;
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[16384];
                for (int n; (n = zip.read(buffer)) > 0; ) out.write(buffer, 0, n);
                result.put("/" + e.getName(), out.toByteArray());
                zip.closeEntry();
            }
            return result;
        } finally {
            try {
                zip.close();
            } catch (IOException ignored) {
            }
        }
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
                        update(false);
                    } catch (Exception ignored) {
                        // Offline: try again later.
                    }
                }
            }.start();
            handler.postDelayed(this, 60 * 60 * 1000);
        }
    };

    private static int parseVersion(String tag) {
        if (tag == null) return 0;
        String clean = tag.trim();
        if (clean.startsWith("v") || clean.startsWith("V")) clean = clean.substring(1);
        try {
            return Integer.parseInt(clean.trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static byte[] get(String address) throws IOException {
        String currentUrl = address;
        for (int hops = 0; hops < 10; hops++) {
            if (currentUrl == null || !currentUrl.toLowerCase(Locale.US).startsWith("https://")) {
                throw new IOException("Update download must use HTTPS.");
            }
            HttpURLConnection c = (HttpURLConnection) new URL(currentUrl).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(20000);
            c.setReadTimeout(60000);
            c.setRequestProperty("User-Agent", "UG Online Produce Store");
            try {
                int code = c.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = c.getHeaderField("Location");
                    if (location == null || location.length() == 0) {
                        throw new IOException("Invalid redirect while downloading update.");
                    }
                    currentUrl = new URL(new URL(currentUrl), location).toString();
                    continue;
                }
                if (code != 200) throw new IOException("Server returned HTTP " + code + ".");
                int expected = c.getContentLength();
                byte[] data = read(c.getInputStream());
                if (expected > 0 && data.length != expected) {
                    throw new IOException("Download was incomplete. Please try again.");
                }
                return data;
            } finally {
                c.disconnect();
            }
        }
        throw new IOException("Too many redirects while downloading update.");
    }

    private void emitUpdateStatus(final String state, final String message, final String tag) {
        final JSONObject payload = new JSONObject();
        try {
            payload.put("state", state);
            if (message != null && message.length() > 0) payload.put("message", message);
            if (tag != null && tag.length() > 0) payload.put("version", tag);
        } catch (Exception ignored) {
            return;
        }
        final String js = "window.__ledgerOnUpdateStatus && window.__ledgerOnUpdateStatus(" + payload.toString() + ");";
        runOnUiThread(new Runnable() {
            public void run() {
                if (!destroyed && web != null) {
                    web.evaluateJavascript(js, null);
                }
            }
        });
    }

    private synchronized boolean update(boolean manual) throws Exception {
        String repo = new String(read(getAssets().open("repo.txt")), "UTF-8").trim();
        if (repo.length() == 0) {
            if (manual) throw new IOException("Update repository is not configured in this build.");
            return false;
        }
        if (manual) {
            emitUpdateStatus("downloading", "Checking latest GitHub release...", "");
        }
        JSONObject release = new JSONObject(new String(
                get("https://api.github.com/repos/" + repo + "/releases/latest"), "UTF-8"));
        String tag = release.optString("tag_name", "");
        lastUpdateTag = tag;
        int latest = parseVersion(tag);
        if (latest <= 0) {
            throw new IOException("Latest release tag is invalid.");
        }
        if (latest <= version) {
            if (manual) {
                emitUpdateStatus("up-to-date", "You already have the latest version.", tag);
            }
            return false;
        }
        JSONArray assets = release.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject a = assets.getJSONObject(i);
            if (!"web.zip".equals(a.getString("name"))) continue;
            String downloadUrl = a.getString("browser_download_url");
            if (downloadUrl == null || !downloadUrl.toLowerCase(Locale.US).startsWith("https://")) {
                throw new IOException("Update download URL must use HTTPS.");
            }
            if (manual) {
                emitUpdateStatus("downloading", "Downloading " + tag + "...", tag);
            }
            byte[] data = get(downloadUrl);
            File temp = new File(getFilesDir(), "web.zip.tmp");
            File dest = new File(getFilesDir(), "web.zip");
            FileOutputStream out = null;
            ZipFile checkZip = null;
            try {
                out = new FileOutputStream(temp);
                out.write(data);
                out.flush();
                try {
                    out.getFD().sync();
                } catch (IOException ignored) {
                }
                out.close();
                out = null;
                checkZip = new ZipFile(temp);
                ZipEntry indexEntry = checkZip.getEntry("index.html");
                if (indexEntry == null || indexEntry.isDirectory()) {
                    throw new IOException("Downloaded web.zip does not contain a valid index.html.");
                }
                InputStream indexStream = checkZip.getInputStream(indexEntry);
                byte[] indexBytes = read(indexStream);
                if (indexBytes == null || indexBytes.length == 0) {
                    throw new IOException("index.html inside web.zip is empty or corrupted.");
                }
                checkZip.close();
                checkZip = null;
                if (!temp.renameTo(dest)) {
                    throw new IOException("Could not replace the installed web.zip.");
                }
            } catch (IOException e) {
                if (checkZip != null) {
                    try {
                        checkZip.close();
                    } catch (IOException ignored) {
                    }
                }
                if (out != null) {
                    try {
                        out.close();
                    } catch (IOException ignored) {
                    }
                }
                temp.delete();
                throw e;
            }
            getSharedPreferences("app", 0).edit().putInt("version", latest).commit();
            version = latest;
            return true;
        }
        throw new IOException("Latest release does not contain web.zip.");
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
        public void requestWorkspaceAuth(final String callbackId, final String scopesJson, final String hint) {
            runOnUiThread(new Runnable() {
                public void run() {
                    String currentUrl = web != null ? web.getUrl() : "";
                    if (currentUrl == null || !currentUrl.startsWith(HOME)) {
                        notifyAuthFailure(callbackId, "forbidden", "Only app pages on https://localhost/ may request authorization.");
                        return;
                    }
                    startWorkspaceAuth(callbackId, scopesJson, hint);
                }
            });
        }

        @JavascriptInterface
        public String consumePendingGoogleAuth() {
            String url = pendingGoogleAuthUrl;
            pendingGoogleAuthUrl = null;
            return url != null ? url : "";
        }

        @JavascriptInterface
        public void print() {
            runOnUiThread(new Runnable() {
                public void run() {
                    PrintManager manager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    manager.print("UG Online Produce Store", web.createPrintDocumentAdapter("UG Online Produce Store"),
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

        @JavascriptInterface
        public void updateNow() {
            synchronized (MainActivity.this) {
                if (updating) return;
                updating = true;
            }
            new Thread(new Runnable() {
                public void run() {
                    try {
                        boolean installed = update(true);
                        if (!installed) return;
                        final String tag = lastUpdateTag;
                        emitUpdateStatus("installing",
                                tag.length() > 0 ? "Installing " + tag + " and reloading..." : "Installing update and reloading...",
                                tag);
                        final Runnable restart = new Runnable() {
                            public void run() {
                                if (!destroyed && !isFinishing() && !isDestroyed()) {
                                    recreate();
                                }
                            }
                        };
                        pendingRestart = restart;
                        handler.postDelayed(restart, 400);
                    } catch (Exception e) {
                        String msg = e.getMessage();
                        if (msg == null || msg.trim().length() == 0) {
                            msg = "Could not download the update. Please check your connection and try again.";
                        }
                        emitUpdateStatus("failed", msg, lastUpdateTag);
                    } finally {
                        synchronized (MainActivity.this) {
                            updating = false;
                        }
                    }
                }
            }).start();
        }
    }

    private void startWorkspaceAuth(final String callbackId, final String scopesJson, final String hint) {
        if (callbackId == null || callbackId.trim().isEmpty()) return;

        List<Scope> requestedScopes = new ArrayList<Scope>();
        try {
            JSONArray arr = new JSONArray(scopesJson != null ? scopesJson : "[]");
            for (int i = 0; i < arr.length(); i++) {
                String s = arr.getString(i).trim();
                if (!s.isEmpty()) {
                    requestedScopes.add(new Scope(s));
                }
            }
        } catch (Exception e) {
            notifyAuthFailure(callbackId, "invalid_scopes", "Invalid scopes requested: " + e.getMessage());
            return;
        }

        if (requestedScopes.isEmpty()) {
            notifyAuthFailure(callbackId, "invalid_scopes", "At least one scope must be requested.");
            return;
        }

        pendingAuthCallbackId = callbackId;

        AuthorizationRequest.Builder builder = AuthorizationRequest.builder()
                .setRequestedScopes(requestedScopes);

        AuthorizationRequest request = builder.build();

        Identity.getAuthorizationClient(MainActivity.this)
                .authorize(request)
                .addOnSuccessListener(new OnSuccessListener<AuthorizationResult>() {
                    @Override
                    public void onSuccess(AuthorizationResult result) {
                        if (result.hasResolution()) {
                            try {
                                startIntentSenderForResult(
                                        result.getPendingIntent().getIntentSender(),
                                        RC_WORKSPACE_AUTH,
                                        null, 0, 0, 0, null
                                );
                            } catch (IntentSender.SendIntentException e) {
                                pendingAuthCallbackId = null;
                                notifyAuthFailure(callbackId, "failed", "Could not start authorization dialog: " + e.getMessage());
                            }
                        } else {
                            pendingAuthCallbackId = null;
                            String token = result.getAccessToken();
                            if (token != null && !token.isEmpty()) {
                                List<String> granted = new ArrayList<String>();
                                if (result.getGrantedScopes() != null) {
                                    for (Scope sc : result.getGrantedScopes()) {
                                        granted.add(sc.getScopeUri());
                                    }
                                }
                                notifyAuthSuccess(callbackId, token, granted);
                            } else {
                                notifyAuthFailure(callbackId, "failed", "No access token was granted.");
                            }
                        }
                    }
                })
                .addOnFailureListener(new OnFailureListener() {
                    @Override
                    public void onFailure(Exception e) {
                        pendingAuthCallbackId = null;
                        handleAuthException(callbackId, e);
                    }
                });
    }

    private void handleAuthException(final String callbackId, final Exception e) {
        String code = "failed";
        String message = "Google authorization failed.";
        if (e instanceof ApiException) {
            ApiException apiException = (ApiException) e;
            int statusCode = apiException.getStatusCode();
            if (statusCode == CommonStatusCodes.CANCELED || statusCode == 12501 || statusCode == 16) {
                code = "cancelled";
                message = "Google Workspace authorization was cancelled.";
            } else if (statusCode == CommonStatusCodes.NETWORK_ERROR || statusCode == 7) {
                code = "network_error";
                message = "Network error connecting to Google. Please check your internet connection.";
            } else if (statusCode == CommonStatusCodes.SIGN_IN_REQUIRED || statusCode == 4) {
                code = "sign_in_required";
                message = "Please sign into a Google account on your device to continue.";
            } else if (statusCode == 12500) {
                code = "failed";
                message = "Google authorization could not be completed. Please ensure your Google account is active.";
            } else {
                code = "failed";
                message = "Google authorization failed (status " + statusCode + ").";
            }
        } else if (e != null && e.getMessage() != null && !e.getMessage().isEmpty()) {
            message = e.getMessage();
        }
        notifyAuthFailure(callbackId, code, message);
    }

    private void notifyAuthSuccess(final String callbackId, final String accessToken, final List<String> grantedScopes) {
        runOnUiThread(new Runnable() {
            public void run() {
                if (destroyed || web == null) return;
                try {
                    JSONObject payload = new JSONObject();
                    payload.put("accessToken", accessToken);
                    JSONArray arr = new JSONArray();
                    for (String s : grantedScopes) {
                        arr.put(s);
                    }
                    payload.put("grantedScopes", arr);
                    String js = "if (window.__ledgerAuthCallbacks && window.__ledgerAuthCallbacks["
                            + JSONObject.quote(callbackId) + "]) {"
                            + "window.__ledgerAuthCallbacks[" + JSONObject.quote(callbackId) + "].resolve("
                            + payload.toString() + ");"
                            + "}";
                    web.evaluateJavascript(js, null);
                } catch (Exception ignored) {
                }
            }
        });
    }

    private void notifyAuthFailure(final String callbackId, final String code, final String message) {
        runOnUiThread(new Runnable() {
            public void run() {
                if (destroyed || web == null) return;
                try {
                    JSONObject payload = new JSONObject();
                    payload.put("code", code);
                    payload.put("message", message);
                    String js = "if (window.__ledgerAuthCallbacks && window.__ledgerAuthCallbacks["
                            + JSONObject.quote(callbackId) + "]) {"
                            + "window.__ledgerAuthCallbacks[" + JSONObject.quote(callbackId) + "].reject("
                            + payload.toString() + ");"
                            + "}";
                    web.evaluateJavascript(js, null);
                } catch (Exception ignored) {
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == RC_WORKSPACE_AUTH) {
            final String cbId = pendingAuthCallbackId;
            pendingAuthCallbackId = null;
            if (cbId == null) return;

            if (result == RESULT_CANCELED) {
                notifyAuthFailure(cbId, "cancelled", "Google Workspace authorization was cancelled.");
                return;
            }

            try {
                AuthorizationResult authorizationResult = Identity.getAuthorizationClient(this)
                        .getAuthorizationResultFromIntent(data);
                String accessToken = authorizationResult.getAccessToken();
                if (accessToken != null && !accessToken.isEmpty()) {
                    List<String> granted = new ArrayList<String>();
                    if (authorizationResult.getGrantedScopes() != null) {
                        for (Scope sc : authorizationResult.getGrantedScopes()) {
                            granted.add(sc.getScopeUri());
                        }
                    }
                    notifyAuthSuccess(cbId, accessToken, granted);
                } else {
                    notifyAuthFailure(cbId, "failed", "No access token returned.");
                }
            } catch (ApiException e) {
                handleAuthException(cbId, e);
            } catch (Exception e) {
                notifyAuthFailure(cbId, "failed", "Authorization error: " + e.getMessage());
            }
            return;
        }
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
        destroyed = true;
        handler.removeCallbacks(updater);
        if (pendingRestart != null) {
            handler.removeCallbacks(pendingRestart);
            pendingRestart = null;
        }
        web.destroy();
        super.onDestroy();
    }
}

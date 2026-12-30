package com.martinb.tableremote;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/** The website's controller page, full screen, in a window of its own: no browser around it, so none of a browser's settings (zoom, "Desktop site"). */
public class MainActivity extends Activity {
    private static final String TAG = "TableRemote";
    private static final String HOME = "https://fisbal.github.io/TableGamesOS/remote/";
    private static final int INK = Color.parseColor("#0B0A08");
    private static final int LEND = 1;

    private final Handler main = new Handler(Looper.getMainLooper());
    private String home = HOME;
    private FrameLayout root;
    private TextView words;
    private WebView web;
    private boolean failed;
    private int tries = 0;
    private WifiManager.WifiLock quick;
    private PermissionRequest asked;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        boolean trial = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (trial) {
            WebView.setWebContentsDebuggingEnabled(true);
            if (getIntent().getStringExtra("url") != null) home = getIntent().getStringExtra("url");
        }
        // a controller waits in the hand while the others play
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_NEVER;
        WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wifi != null) {
            quick = wifi.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, TAG);
            quick.setReferenceCounted(false);
        }
        root = new FrameLayout(this);
        root.setBackgroundColor(INK);
        words = new TextView(this);
        words.setText(R.string.offline);
        words.setTextColor(Color.parseColor("#D4AD62"));
        words.setTextSize(20);
        words.setGravity(Gravity.CENTER);
        words.setVisibility(View.GONE);
        setContentView(root);
        open();
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    private void open() {
        root.removeAllViews();
        web = new WebView(this);
        web.setBackgroundColor(INK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        web.addJavascriptInterface(new Phone(), "TableRemoteApp");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest r) {
                main.post(() -> lend(r));
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                boolean app = String.valueOf(r.getUrl().getPath()).endsWith(".apk"); // a new version: the browser downloads it
                if (!app && String.valueOf(Uri.parse(home).getHost()).equals(r.getUrl().getHost())) return false;
                // anything that is not ours belongs in the browser
                if ("https".equals(r.getUrl().getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                    } catch (RuntimeException e) {
                        Log.w(TAG, "no browser");
                    }
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) again("no page: " + e.getDescription());
            }

            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (r.isForMainFrame()) again("page refused: " + e.getStatusCode());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (failed || v != web) return;
                tries = 0;
                words.setVisibility(View.GONE);
                v.setVisibility(View.VISIBLE);
                Log.i(TAG, "page ready, " + v.getSettings().getUserAgentString());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                Log.w(TAG, "the page's process ended");
                main.post(() -> { if (!isFinishing()) { root.removeView(v); v.destroy(); open(); } });
                return true;
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        root.addView(words, new FrameLayout.LayoutParams(-1, -1));
        load();
    }

    /** What the page may ask. */
    private final class Phone {
        /** The text last copied, for "Paste": a page in an app is not given it by itself. Read only when the player taps that button. */
        @JavascriptInterface
        public String paste() {
            ClipboardManager c = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            ClipData d = c == null ? null : c.getPrimaryClip();
            CharSequence t = d == null || d.getItemCount() == 0 ? null : d.getItemAt(0).coerceToText(MainActivity.this);
            return t == null ? "" : t.toString();
        }

        /** This version can lend the camera (scanning the code on the TV). */
        @JavascriptInterface
        public boolean camera() {
            return getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY);
        }
    }

    /** Talking at the table, scanning the TV: only for our own page, only the microphone or the camera, one at a time. */
    private void lend(PermissionRequest r) {
        boolean ours = String.valueOf(Uri.parse(home).getHost()).equals(r.getOrigin().getHost());
        String what = r.getResources().length != 1 ? null : PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]) ? Manifest.permission.RECORD_AUDIO
            : PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r.getResources()[0]) ? Manifest.permission.CAMERA : null;
        if (!ours || what == null) {
            r.deny();
        } else if (checkSelfPermission(what) == PackageManager.PERMISSION_GRANTED) {
            r.grant(r.getResources());
        } else {
            if (asked != null) asked.deny();
            asked = r;
            requestPermissions(new String[] {what}, LEND);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != LEND || asked == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) asked.grant(asked.getResources());
        else asked.deny();
        asked = null;
    }

    private void load() {
        failed = false;
        web.loadUrl(home);
        web.requestFocus();
    }

    private void again(String why) {
        Log.w(TAG, why);
        failed = true;
        web.setVisibility(View.INVISIBLE);
        words.setVisibility(View.VISIBLE);
        main.removeCallbacksAndMessages(null);
        main.postDelayed(this::load, Math.min(15000, 2000L * ++tries));
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (quick != null) quick.acquire();
    }

    @Override
    protected void onPause() {
        if (quick != null) quick.release();
        super.onPause();
    }

    @SuppressWarnings("deprecation")
    private void whole() {
        // always a change, or Android takes no notice of it
        root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (!has) return;
        whole();
        // a phone that is still busy opening the app may put its bars back
        main.postDelayed(this::whole, 700);
        main.postDelayed(this::whole, 2000);
    }

    /** Back is a step back in the page (it asks before a table is left); at the first page the app goes to the background, the table stays. */
    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (!failed && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }
}

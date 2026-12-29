package com.martinb.tabletv;

import android.app.Activity;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/** The website's TV page, full screen. The remote control has one use: Back leaves the table, then the app. */
public class MainActivity extends Activity {
    private static final String TAG = "TableTV";
    private static final String HOME = "https://fisbal.github.io/TableGamesOS/?tvbox=1";
    private static final int INK = Color.parseColor("#0B0A08");

    private final Handler main = new Handler(Looper.getMainLooper());
    private String home = HOME;
    private FrameLayout root;
    private TextView words;
    private WebView web;
    private boolean failed;
    private int tries = 0;
    private WifiManager.WifiLock quick;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        boolean trial = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (trial) {
            WebView.setWebContentsDebuggingEnabled(true);
            if (getIntent().getStringExtra("url") != null) home = getIntent().getStringExtra("url");
        }
        // a table must stay in sight while people think
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // a press on a phone must show at once: the Wi-Fi may not doze between two messages, and the TV leaves out its slow picture effects
        WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wifi != null) {
            quick = wifi.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, TAG);
            quick.setReferenceCounted(false);
        }
        if (Build.VERSION.SDK_INT >= 30) getWindow().setPreferMinimalPostProcessing(true);
        root = new FrameLayout(this);
        root.setBackgroundColor(INK);
        words = new TextView(this);
        words.setText(R.string.offline);
        words.setTextColor(Color.parseColor("#D4AD62"));
        words.setTextSize(24);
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
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        web.addJavascriptInterface(new Tv(), "TableTV");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !String.valueOf(Uri.parse(home).getHost()).equals(r.getUrl().getHost());
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) again("no page: " + (Build.VERSION.SDK_INT >= 23 ? e.getDescription() : ""));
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

            /** Small sticks run out of memory: the page starts again, and the phone can send the table again. */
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
    private final class Tv {
        /** The TV's name in its own settings ("Living room"): the phones show it instead of a number. It goes from TV to phone, to nobody else. */
        @JavascriptInterface
        public String name() {
            String n = Build.VERSION.SDK_INT >= 25 ? Settings.Global.getString(getContentResolver(), Settings.Global.DEVICE_NAME) : null;
            return n == null ? "" : n;
        }
    }

    private void load() {
        failed = false;
        web.loadUrl(home);
        web.requestFocus();
    }

    /** The TV is often faster than its Wi-Fi. */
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
        Log.i(TAG, "quick Wi-Fi: " + (quick != null && quick.isHeld()));
    }

    @Override
    protected void onPause() {
        if (quick != null) quick.release();
        super.onPause();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has) root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        // not web.canGoBack(): Chromium leaves out the steps that a page adds while nobody touches it
        if (failed) finish();
        else web.evaluateJavascript("!!(window.__tvBack&&__tvBack())", left -> { if (!"true".equals(left)) finish(); });
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }
}

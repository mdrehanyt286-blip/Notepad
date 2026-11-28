package com.rehanvip.ai;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Thin, offline-aware WebView wrapper around the locally running REHANVIP AI server. */
public class MainActivity extends Activity {
  private static final String DEFAULT_URL = "http://127.0.0.1:8000";
  private static final String PREFS = "rehanvip";
  private static final int FILE_REQUEST = 1001;
  private static final int PERMISSION_REQUEST = 1002;

  private WebView web;
  private ValueCallback<Uri[]> filePathCallback;
  private String appUrl;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
    appUrl = prefs.getString("url", DEFAULT_URL);

    web = new WebView(this);
    setContentView(web);

    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setDatabaseEnabled(true);
    settings.setAllowFileAccess(true);
    settings.setAllowContentAccess(true);
    settings.setLoadWithOverviewMode(true);
    settings.setUseWideViewPort(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setJavaScriptCanOpenWindowsAutomatically(true);
    settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
      CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
    }
    CookieManager.getInstance().setAcceptCookie(true);

    web.addJavascriptInterface(new JsBridge(), "RehanVIP");
    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, String url) {
        if (url.startsWith(appUrl) || url.startsWith("file:///android_asset/")) return false;
        if (url.startsWith("http://") || url.startsWith("https://")) {
          try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
          } catch (Exception ignored) {
            // No browser installed: stay inside the app.
          }
          return true;
        }
        return true;
      }

      @Override
      public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
        if (failingUrl != null && failingUrl.startsWith(appUrl)) {
          view.loadUrl("file:///android_asset/offline.html");
        }
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        setTitle("REHANVIP AI");
      }
    });

    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (filePathCallback != null) filePathCallback.onReceiveValue(null);
        filePathCallback = callback;
        try {
          startActivityForResult(params.createIntent(), FILE_REQUEST);
        } catch (Exception error) {
          filePathCallback.onReceiveValue(null);
          filePathCallback = null;
        }
        return true;
      }

      @Override
      public void onPermissionRequest(final PermissionRequest request) {
        request.grant(request.getResources());
      }
    });

    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      requestPermissions(
          new String[] { Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA },
          PERMISSION_REQUEST);
    }

    web.loadUrl(appUrl);
  }

  /** Small bridge used only by the bundled offline screen. */
  private class JsBridge {
    @JavascriptInterface
    public void retry() {
      runOnUiThread(new Runnable() {
        @Override public void run() { web.loadUrl(appUrl); }
      });
    }

    @JavascriptInterface
    public void setUrl(String value) {
      if (value == null) return;
      String next = value.trim();
      if (!next.startsWith("http://") && !next.startsWith("https://")) return;
      appUrl = next.replaceAll("/+$", "");
      getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("url", appUrl).apply();
      runOnUiThread(new Runnable() {
        @Override public void run() { web.loadUrl(appUrl); }
      });
    }

    @JavascriptInterface
    public String getUrl() {
      return appUrl;
    }
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (requestCode != FILE_REQUEST || filePathCallback == null) return;

    Uri[] results = null;
    if (resultCode == RESULT_OK && data != null) {
      Uri single = data.getData();
      if (single != null) {
        results = new Uri[] { single };
      } else if (data.getClipData() != null) {
        int count = data.getClipData().getItemCount();
        results = new Uri[count];
        for (int i = 0; i < count; i++) {
          results[i] = data.getClipData().getItemAt(i).getUri();
        }
      }
    }
    filePathCallback.onReceiveValue(results);
    filePathCallback = null;
  }

  @Override
  public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack();
    else super.onBackPressed();
  }

  @Override
  protected void onDestroy() {
    if (web != null) web.destroy();
    super.onDestroy();
  }
}

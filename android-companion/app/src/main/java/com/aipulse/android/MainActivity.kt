package com.aipulse.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var splashOverlay: LinearLayout
    private lateinit var offlineOverlay: LinearLayout
    private var splashDismissed = false

    companion object {
        private const val APP_URL = "https://owlprog67.github.io/ai-pulse/"
        private const val OBSIDIAN = 0xFF07080B.toInt()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = OBSIDIAN
        window.navigationBarColor = OBSIDIAN
        WindowCompat.setDecorFitsSystemWindows(window, true)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                "ai_pulse_done",
                "AI Pulse — Задачи",
                NotificationManager.IMPORTANCE_HIGH
            )
            nm.createNotificationChannel(channel)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 101)
            }
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(OBSIDIAN)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(OBSIDIAN)
            overScrollMode = View.OVER_SCROLL_NEVER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                mediaPlaybackRequiresUserGesture = false
                useWideViewPort = true
                loadWithOverviewMode = true
            }
            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            addJavascriptInterface(object {
                @JavascriptInterface
                fun notify(title: String, body: String) {
                    val nm = getSystemService(NotificationManager::class.java)
                    val notif = NotificationCompat.Builder(this@MainActivity, "ai_pulse_done")
                        .setSmallIcon(R.mipmap.ic_launcher)
                        .setContentTitle(title)
                        .setContentText(body)
                        .setPriority(NotificationCompat.PRIORITY_HIGH)
                        .setAutoCancel(true)
                        .build()
                    nm.notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notif)
                }
            }, "AndroidPulse")
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    offlineOverlay.visibility = View.GONE
                    dismissSplashSmoothly()
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true) {
                        dismissSplashSmoothly()
                        offlineOverlay.visibility = View.VISIBLE
                    }
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    val host = uri.host.orEmpty()
                    if (host.endsWith("github.io") || host.endsWith(".ts.net") ||
                        host.startsWith("192.168.") || host.startsWith("100.") || host == "localhost"
                    ) {
                        return false
                    }
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(uri.toString())))
                        true
                    } catch (_: Exception) {
                        false
                    }
                }
            }
        }

        // Smooth native obsidian splash overlay with bespoke brand icon
        splashOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(OBSIDIAN)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            val logoView = ImageView(this@MainActivity).apply {
                setImageResource(R.mipmap.ic_launcher)
                val px = (88 * resources.displayMetrics.density).toInt()
                layoutParams = LinearLayout.LayoutParams(px, px)
            }
            val titleView = TextView(this@MainActivity).apply {
                text = "AI PULSE"
                setTextColor(Color.parseColor("#F3F4F6"))
                textSize = 18f
                letterSpacing = 0.14f
                gravity = Gravity.CENTER
                setPadding(0, (18 * resources.displayMetrics.density).toInt(), 0, 0)
            }
            addView(logoView)
            addView(titleView)
        }

        // Clean offline retry screen
        offlineOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(OBSIDIAN)
            visibility = View.GONE
            setPadding(48, 48, 48, 48)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            val msg = TextView(this@MainActivity).apply {
                text = "Нет подключения к сети"
                setTextColor(Color.parseColor("#F3F4F6"))
                textSize = 17f
                gravity = Gravity.CENTER
            }
            val retryBtn = TextView(this@MainActivity).apply {
                text = "Повторить"
                setTextColor(Color.parseColor("#080A0D"))
                setBackgroundColor(Color.parseColor("#F7A600"))
                textSize = 14f
                gravity = Gravity.CENTER
                setPadding(48, 24, 48, 24)
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
                lp.topMargin = (20 * resources.displayMetrics.density).toInt()
                layoutParams = lp
                setOnClickListener {
                    visibility = View.GONE
                    webView.loadUrl(APP_URL)
                }
            }
            addView(msg)
            addView(retryBtn)
        }

        root.addView(webView)
        root.addView(offlineOverlay)
        root.addView(splashOverlay)
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        webView.loadUrl(APP_URL)
    }

    private fun dismissSplashSmoothly() {
        if (splashDismissed) return
        splashDismissed = true
        splashOverlay.animate()
            .alpha(0f)
            .scaleX(1.04f)
            .scaleY(1.04f)
            .setDuration(320)
            .withEndAction { splashOverlay.visibility = View.GONE }
            .start()
    }
}

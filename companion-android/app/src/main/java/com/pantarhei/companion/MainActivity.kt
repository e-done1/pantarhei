package com.pantarhei.companion

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.util.Base64
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private val prefsName = "pantarhei_companion_prefs"
    private val keyCompanionUrl = "paired_companion_url"

    private var webView: WebView? = null
    private var activePairedUrl: String? = null
    private var mediaRecorder: MediaRecorder? = null
    private var audioFile: File? = null
    private var cameraOutputFile: File? = null
    private var pendingCameraTarget: String = "front"
    private var tts: TextToSpeech? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private fun isPrivateOrLocalHost(host: String?): Boolean {
        val h = host?.trim()?.lowercase(Locale.US) ?: return false
        if (h == "localhost" || h == "127.0.0.1" || h == "::1" || h == "[::1]") return true
        if (h.endsWith(".local") || h.endsWith(".lan")) return true
        val parts = h.split(".")
        if (parts.size == 4) {
            val a = parts[0].toIntOrNull()
            val b = parts[1].toIntOrNull()
            val c = parts[2].toIntOrNull()
            val d = parts[3].toIntOrNull()
            if (a != null && b != null && c != null && d != null &&
                a in 0..255 && b in 0..255 && c in 0..255 && d in 0..255
            ) {
                if (a == 10 || a == 127) return true
                if (a == 192 && b == 168) return true
                if (a == 172 && b in 16..31) return true
                if (a == 169 && b == 254) return true
            }
        }
        return false
    }

    private fun isAllowedCompanionUrl(raw: String?): Boolean {
        if (raw.isNullOrBlank()) return false
        return try {
            val uri = Uri.parse(raw.trim())
            val scheme = uri.scheme?.lowercase(Locale.US)
            val validScheme = scheme == "http" || scheme == "https"
            val hasCompanionView = uri.getQueryParameter("view") == "companion" ||
                raw.contains("view=companion")
            validScheme && hasCompanionView && isPrivateOrLocalHost(uri.host)
        } catch (_: Exception) {
            false
        }
    }

    private fun normalizeEffectivePort(uri: Uri): Int {
        if (uri.port > 0) return uri.port
        return if (uri.scheme?.equals("https", ignoreCase = true) == true) 443 else 80
    }

    private fun isSamePairedOrigin(target: Uri, baseUrl: String?): Boolean {
        val base = try {
            if (baseUrl.isNullOrBlank()) null else Uri.parse(baseUrl)
        } catch (_: Exception) {
            null
        } ?: return false
        return target.scheme.equals(base.scheme, ignoreCase = true) &&
            target.host.equals(base.host, ignoreCase = true) &&
            normalizeEffectivePort(target) == normalizeEffectivePort(base)
    }

    private fun isSamePairedHost(target: Uri, baseUrl: String?): Boolean {
        val base = try {
            if (baseUrl.isNullOrBlank()) null else Uri.parse(baseUrl)
        } catch (_: Exception) {
            null
        } ?: return false
        val scheme = target.scheme?.lowercase(Locale.US)
        if (scheme != "http" && scheme != "https") return false
        return target.scheme.equals(base.scheme, ignoreCase = true) &&
            target.host.equals(base.host, ignoreCase = true) &&
            isPrivateOrLocalHost(target.host)
    }

    private fun sanitizeFilename(raw: String?, fallback: String): String {
        val cleaned = raw
            ?.trim()
            ?.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            ?.trim('_')
            ?.take(120)
            .orEmpty()
        return if (cleaned.isNotEmpty()) cleaned else fallback
    }

    private fun saveBytesToDownloads(bytes: ByteArray, filename: String, mimeType: String): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        return try {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, filename)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            }
            val resolver = contentResolver
            val itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
            resolver.openOutputStream(itemUri)?.use { out ->
                out.write(bytes)
                out.flush()
            } ?: run {
                resolver.delete(itemUri, null, null)
                return false
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun shareBytesWithChooser(
        bytes: ByteArray,
        filename: String,
        mimeType: String,
        subject: String?,
        bodyText: String?
    ) {
        try {
            val outFile = File(cacheDir, filename)
            outFile.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(
                this,
                "${packageName}.fileprovider",
                outFile
            )
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = mimeType
                putExtra(Intent.EXTRA_STREAM, uri)
                if (!subject.isNullOrBlank()) putExtra(Intent.EXTRA_SUBJECT, subject)
                if (!bodyText.isNullOrBlank()) putExtra(Intent.EXTRA_TEXT, bodyText)
                clipData = ClipData.newRawUri(filename, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(sendIntent, "Share $filename"))
        } catch (_: Exception) {
            Toast.makeText(this, "Could not share file $filename.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun downloadPairedUrlBytes(
        url: String,
        suggestedFilename: String?,
        mimeType: String?,
        viaShare: Boolean
    ) {
        val targetUri = try {
            Uri.parse(url.trim())
        } catch (_: Exception) {
            null
        }
        if (targetUri == null || !isSamePairedHost(targetUri, activePairedUrl)) {
            runOnUiThread {
                Toast.makeText(this, "Blocked download from non-paired host.", Toast.LENGTH_SHORT).show()
            }
            return
        }
        Thread {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(targetUri.toString()).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 15000
                    readTimeout = 60000
                    instanceFollowRedirects = false
                }
                val code = conn.responseCode
                if (code !in 200..299) {
                    runOnUiThread {
                        Toast.makeText(this, "Download failed (HTTP $code).", Toast.LENGTH_SHORT).show()
                    }
                    return@Thread
                }
                val resolvedMime = mimeType?.takeIf { it.isNotBlank() }
                    ?: conn.contentType?.substringBefore(';')?.trim()?.takeIf { it.isNotBlank() }
                    ?: "application/octet-stream"
                val disposition = conn.getHeaderField("Content-Disposition")
                val rawName = suggestedFilename?.takeIf { it.isNotBlank() }
                    ?: URLUtil.guessFileName(targetUri.toString(), disposition, resolvedMime)
                val safeName = sanitizeFilename(rawName, "pantarhei_download.bin")
                val bytes = conn.inputStream.use { it.readBytes() }
                runOnUiThread {
                    if (viaShare) {
                        shareBytesWithChooser(bytes, safeName, resolvedMime, "PantaRhei $safeName", null)
                    } else if (saveBytesToDownloads(bytes, safeName, resolvedMime)) {
                        Toast.makeText(this, "Saved to Downloads: $safeName", Toast.LENGTH_LONG).show()
                    } else {
                        shareBytesWithChooser(bytes, safeName, resolvedMime, "PantaRhei $safeName", null)
                    }
                }
            } catch (_: Exception) {
                runOnUiThread {
                    Toast.makeText(this, "Download failed — check tablet Wi-Fi.", Toast.LENGTH_SHORT).show()
                }
            } finally {
                try {
                    conn?.disconnect()
                } catch (_: Exception) {}
            }
        }.start()
    }

    private fun notifyJsAudioCancelled() {
        webView?.post {
            webView?.evaluateJavascript(
                "window.__prOnAndroidAudio && window.__prOnAndroidAudio('', 'audio/mp4');",
                null
            )
        }
    }

    private fun notifyJsSpeechResult(transcript: String) {
        val quoted = JSONObject.quote(transcript)
        webView?.post {
            webView?.evaluateJavascript(
                "window.__prOnAndroidSpeech && window.__prOnAndroidSpeech($quoted);",
                null
            )
        }
    }

    private fun cleanupCameraTempFile() {
        try {
            cameraOutputFile?.delete()
        } catch (_: Exception) {
        } finally {
            cameraOutputFile = null
        }
    }

    private fun cleanupAudioTempFile() {
        try {
            audioFile?.delete()
        } catch (_: Exception) {
        } finally {
            audioFile = null
        }
    }

    private val requestMicPermLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) beginAudioRecording() else notifyJsAudioCancelled()
        }

    private val requestCamPermLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) {
                launchCameraIntent()
            } else {
                Toast.makeText(this, "Camera permission is required for bag photos.", Toast.LENGTH_SHORT).show()
            }
        }

    private fun stripTransientParams(raw: String): String {
        return try {
            val uri = Uri.parse(raw)
            val queryNames = uri.queryParameterNames
            if (queryNames.isEmpty()) return raw
            val transient = setOf("lc", "t", "tx")
            if (queryNames.none { it in transient }) return raw
            val builder = uri.buildUpon().clearQuery()
            for (name in queryNames) {
                if (name in transient) continue
                for (value in uri.getQueryParameters(name)) {
                    builder.appendQueryParameter(name, value)
                }
            }
            builder.build().toString()
        } catch (_: Exception) {
            raw
        }
    }

    private val qrLauncher = registerForActivityResult(ScanContract()) { result ->
        val raw = result.contents?.trim() ?: return@registerForActivityResult
        if (isAllowedCompanionUrl(raw)) {
            getSharedPreferences(prefsName, MODE_PRIVATE)
                .edit()
                .putString(keyCompanionUrl, stripTransientParams(raw))
                .apply()
            loadPairedCompanion(raw)
        } else {
            Toast.makeText(this, "Invalid or non-LAN PantaRhei Companion QR.", Toast.LENGTH_SHORT).show()
        }
    }

    private val speechLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
            val transcript = if (res.resultCode == Activity.RESULT_OK) {
                res.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                    ?.firstOrNull()
                    ?.trim()
                    .orEmpty()
            } else {
                ""
            }
            notifyJsSpeechResult(transcript)
        }

    private val cameraLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
            val file = cameraOutputFile
            try {
                if (res.resultCode == Activity.RESULT_OK && file != null && file.exists() && file.length() > 0) {
                    val b64 = encodeScaledFileToJpegBase64(file, 1024, 82)
                    if (!b64.isNullOrEmpty()) {
                        val quotedB64 = JSONObject.quote(b64)
                        val quotedTarget = JSONObject.quote(pendingCameraTarget)
                        webView?.post {
                            webView?.evaluateJavascript(
                                "window.__prOnAndroidCameraPhoto && window.__prOnAndroidCameraPhoto($quotedB64, $quotedTarget);",
                                null
                            )
                        }
                    }
                } else if (res.resultCode == Activity.RESULT_OK) {
                    @Suppress("DEPRECATION")
                    val thumb = res.data?.extras?.get("data") as? Bitmap
                    if (thumb != null) {
                        val out = ByteArrayOutputStream()
                        thumb.compress(Bitmap.CompressFormat.JPEG, 82, out)
                        val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                        val quotedB64 = JSONObject.quote(b64)
                        val quotedTarget = JSONObject.quote(pendingCameraTarget)
                        webView?.post {
                            webView?.evaluateJavascript(
                                "window.__prOnAndroidCameraPhoto && window.__prOnAndroidCameraPhoto($quotedB64, $quotedTarget);",
                                null
                            )
                        }
                    }
                }
            } catch (_: Exception) {
            } finally {
                cleanupCameraTempFile()
            }
        }

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
            val cb = filePathCallback
            filePathCallback = null
            if (cb == null) return@registerForActivityResult
            val uri = if (res.resultCode == Activity.RESULT_OK) res.data?.data else null
            cb.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        }

    private fun encodeScaledFileToJpegBase64(file: File, maxDim: Int, quality: Int): String? {
        val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, boundsOpts)
        val srcW = boundsOpts.outWidth
        val srcH = boundsOpts.outHeight
        if (srcW <= 0 || srcH <= 0) return null

        var sampleSize = 1
        var longest = maxOf(srcW, srcH)
        while (longest / sampleSize > maxDim * 2) {
            sampleSize *= 2
        }
        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        val decoded = BitmapFactory.decodeFile(file.absolutePath, decodeOpts) ?: return null
        val curLongest = maxOf(decoded.width, decoded.height)
        val scaled = if (curLongest > maxDim) {
            val ratio = maxDim.toFloat() / curLongest.toFloat()
            val targetW = maxOf(1, (decoded.width * ratio).toInt())
            val targetH = maxOf(1, (decoded.height * ratio).toInt())
            Bitmap.createScaledBitmap(decoded, targetW, targetH, true).also {
                if (it !== decoded) decoded.recycle()
            }
        } else {
            decoded
        }
        return try {
            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, quality, out)
            Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        } finally {
            scaled.recycle()
        }
    }

    private fun applySystemBarInsets(rootView: android.view.View) {
        ViewCompat.setOnApplyWindowInsetsListener(rootView) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val wv = webView
                if (wv != null && wv.canGoBack()) {
                    wv.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        tts = TextToSpeech(this) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale.US
            }
        }

        val savedUrl = getSharedPreferences(prefsName, MODE_PRIVATE)
            .getString(keyCompanionUrl, null)
            ?.takeIf { isAllowedCompanionUrl(it) }
        val launchDataUrl = intent?.data?.toString()?.takeIf { isAllowedCompanionUrl(it) }
        if (!launchDataUrl.isNullOrBlank()) {
            getSharedPreferences(prefsName, MODE_PRIVATE)
                .edit()
                .putString(keyCompanionUrl, stripTransientParams(launchDataUrl))
                .apply()
        }

        val initialUrl = launchDataUrl ?: savedUrl
        if (!initialUrl.isNullOrBlank()) {
            loadPairedCompanion(initialUrl)
        } else {
            showOnboardingScreen()
        }
    }

    override fun onPause() {
        super.onPause()
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {}
    }

    private fun showOnboardingScreen() {
        webView?.destroy()
        webView = null
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#07090d"))
            setPadding(64, 64, 64, 64)
        }

        val title = TextView(this).apply {
            text = "PantaRhei LAN Companion"
            textSize = 22f
            setTextColor(Color.parseColor("#fbbf24"))
            gravity = Gravity.CENTER
        }
        val subtitle = TextView(this).apply {
            text = "Scan your DE1 tablet's Companion Pairing QR once to enable native microphone & camera over local Wi-Fi."
            textSize = 14f
            setTextColor(Color.parseColor("#cbd5e1"))
            gravity = Gravity.CENTER
            setPadding(0, 24, 0, 48)
        }
        val scanBtn = Button(this).apply {
            text = "Scan Tablet Companion QR"
            setBackgroundColor(Color.parseColor("#fbbf24"))
            setTextColor(Color.parseColor("#0f172a"))
            setOnClickListener { startQrPairing() }
        }

        layout.addView(title)
        layout.addView(subtitle)
        layout.addView(scanBtn)
        applySystemBarInsets(layout)
        setContentView(layout)
    }

    private fun showConnectionErrorScreen(failedUrl: String, message: String) {
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#07090d"))
            setPadding(64, 64, 64, 64)
        }

        val title = TextView(this).apply {
            text = "Unable to Reach Tablet"
            textSize = 20f
            setTextColor(Color.parseColor("#f87171"))
            gravity = Gravity.CENTER
        }
        val subtitle = TextView(this).apply {
            text = "Check that your phone and DE1 tablet are on the same local Wi-Fi.\n($message)"
            textSize = 13f
            setTextColor(Color.parseColor("#cbd5e1"))
            gravity = Gravity.CENTER
            setPadding(0, 20, 0, 36)
        }
        val retryBtn = Button(this).apply {
            text = "Retry Connection"
            setBackgroundColor(Color.parseColor("#38bdf8"))
            setTextColor(Color.parseColor("#0f172a"))
            setOnClickListener { loadPairedCompanion(failedUrl) }
        }
        val repairBtn = Button(this).apply {
            text = "Re-pair Tablet QR"
            setBackgroundColor(Color.parseColor("#fbbf24"))
            setTextColor(Color.parseColor("#0f172a"))
            setOnClickListener { startQrPairing() }
        }

        layout.addView(title)
        layout.addView(subtitle)
        layout.addView(retryBtn)
        layout.addView(repairBtn)
        applySystemBarInsets(layout)
        setContentView(layout)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun loadPairedCompanion(url: String) {
        if (!isAllowedCompanionUrl(url)) {
            showOnboardingScreen()
            return
        }
        activePairedUrl = url
        webView?.destroy()
        val newWebView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#07090d"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            addJavascriptInterface(CompanionJsBridge(), "PantaRheiAndroid")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val target = request?.url ?: return true
                    val scheme = target.scheme?.lowercase(Locale.US)
                    if (scheme == "mailto") {
                        return try {
                            startActivity(Intent(Intent.ACTION_SENDTO, target))
                            true
                        } catch (_: Exception) {
                            true
                        }
                    }
                    if (scheme == "tel") {
                        return try {
                            startActivity(Intent(Intent.ACTION_DIAL, target))
                            true
                        } catch (_: Exception) {
                            true
                        }
                    }
                    return !isSamePairedOrigin(target, activePairedUrl)
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        val desc = error?.description?.toString() ?: "Network unreachable"
                        showConnectionErrorScreen(url, desc)
                    }
                }
            }
            setDownloadListener { downloadUrl, _, contentDisposition, mimeType, _ ->
                val guessed = URLUtil.guessFileName(downloadUrl, contentDisposition, mimeType)
                downloadPairedUrlBytes(downloadUrl, guessed, mimeType, viaShare = false)
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        type = "*/*"
                    }
                    return try {
                        fileChooserLauncher.launch(intent)
                        true
                    } catch (_: Exception) {
                        this@MainActivity.filePathCallback = null
                        filePathCallback?.onReceiveValue(null)
                        false
                    }
                }
            }
        }
        webView = newWebView
        applySystemBarInsets(newWebView)
        setContentView(newWebView)
        newWebView.loadUrl(url)
    }

    private fun startQrPairing() {
        val opts = ScanOptions().apply {
            setPrompt("Point at PantaRhei Tablet Companion QR")
            setBeepEnabled(true)
            setOrientationLocked(false)
        }
        qrLauncher.launch(opts)
    }

    private fun beginAudioRecording() {
        try {
            mediaRecorder?.release()
        } catch (_: Exception) {}
        mediaRecorder = null
        cleanupAudioTempFile()

        try {
            val out = File(cacheDir, "voice_cmd_${System.currentTimeMillis()}.m4a")
            audioFile = out
            @Suppress("DEPRECATION")
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(this)
            } else {
                MediaRecorder()
            }
            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setAudioEncodingBitRate(64000)
            rec.setAudioSamplingRate(16000)
            rec.setOutputFile(out.absolutePath)
            rec.setOnErrorListener { _, _, _ ->
                try {
                    rec.release()
                } catch (_: Exception) {}
                if (mediaRecorder === rec) mediaRecorder = null
                cleanupAudioTempFile()
                notifyJsAudioCancelled()
            }
            rec.prepare()
            rec.start()
            mediaRecorder = rec
        } catch (_: Exception) {
            mediaRecorder = null
            cleanupAudioTempFile()
            notifyJsAudioCancelled()
        }
    }

    private fun finishAudioRecording() {
        val rec = mediaRecorder
        mediaRecorder = null
        if (rec != null) {
            try {
                rec.stop()
            } catch (_: Exception) {
            } finally {
                try {
                    rec.release()
                } catch (_: Exception) {}
            }
        }
        val f = audioFile
        try {
            if (f != null && f.exists() && f.length() > 0) {
                val bytes = f.readBytes()
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                val quoted = JSONObject.quote(b64)
                webView?.post {
                    webView?.evaluateJavascript(
                        "window.__prOnAndroidAudio && window.__prOnAndroidAudio($quoted, 'audio/mp4');",
                        null
                    )
                }
            } else {
                notifyJsAudioCancelled()
            }
        } catch (_: Exception) {
            notifyJsAudioCancelled()
        } finally {
            cleanupAudioTempFile()
        }
    }

    private fun launchCameraIntent() {
        cleanupCameraTempFile()
        try {
            val outFile = File(cacheDir, "bag_photo_${System.currentTimeMillis()}.jpg")
            cameraOutputFile = outFile
            val photoUri = FileProvider.getUriForFile(
                this,
                "${packageName}.fileprovider",
                outFile
            )
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, photoUri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            cameraLauncher.launch(intent)
        } catch (_: Exception) {
            cleanupCameraTempFile()
            Toast.makeText(this, "No compatible camera app available.", Toast.LENGTH_SHORT).show()
        }
    }

    inner class CompanionJsBridge {
        @JavascriptInterface
        fun isAndroidWrapper(): Boolean = true

        @JavascriptInterface
        fun startMicRecording() {
            runOnUiThread {
                val granted = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED
                if (granted) beginAudioRecording()
                else requestMicPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
            }
        }

        @JavascriptInterface
        fun stopMicRecording() {
            runOnUiThread { finishAudioRecording() }
        }

        @JavascriptInterface
        fun startSpeechRecognition(localeTag: String?) {
            runOnUiThread {
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(
                        RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                        RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                    )
                    if (!localeTag.isNullOrBlank()) {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag)
                    }
                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak espresso cockpit command")
                }
                try {
                    speechLauncher.launch(intent)
                } catch (_: ActivityNotFoundException) {
                    notifyJsSpeechResult("")
                    Toast.makeText(
                        this@MainActivity,
                        "No speech recognizer installed on this device.",
                        Toast.LENGTH_SHORT
                    ).show()
                } catch (_: Exception) {
                    notifyJsSpeechResult("")
                }
            }
        }

        @JavascriptInterface
        fun captureCameraPhoto(target: String?) {
            pendingCameraTarget = if (target == "back") "back" else "front"
            runOnUiThread {
                val granted = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.CAMERA
                ) == PackageManager.PERMISSION_GRANTED
                if (granted) launchCameraIntent()
                else requestCamPermLauncher.launch(Manifest.permission.CAMERA)
            }
        }

        @JavascriptInterface
        fun scanPairingQr() {
            runOnUiThread { startQrPairing() }
        }

        @JavascriptInterface
        fun speakFeedback(text: String?) {
            if (!text.isNullOrBlank()) {
                tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pr_voice_ack")
            }
        }

        @JavascriptInterface
        fun saveTextFile(filename: String?, mimeType: String?, content: String?, shareMode: String?) {
            if (content == null) return
            val safeName = sanitizeFilename(filename, "pantarhei_export.json")
            val resolvedMime = mimeType?.takeIf { it.isNotBlank() } ?: "application/json"
            val bytes = content.toByteArray(Charsets.UTF_8)
            val mode = shareMode?.trim()?.lowercase(Locale.US) ?: "save"
            runOnUiThread {
                if (mode == "email" || mode == "share") {
                    shareBytesWithChooser(
                        bytes,
                        safeName,
                        resolvedMime,
                        "PantaRhei $safeName",
                        "Exported $safeName (${(bytes.size / 1024).coerceAtLeast(1)} KB) from PantaRhei Companion."
                    )
                } else if (saveBytesToDownloads(bytes, safeName, resolvedMime)) {
                    Toast.makeText(this@MainActivity, "Saved to Downloads: $safeName", Toast.LENGTH_LONG).show()
                } else {
                    shareBytesWithChooser(
                        bytes,
                        safeName,
                        resolvedMime,
                        "PantaRhei $safeName",
                        null
                    )
                }
            }
        }

        @JavascriptInterface
        fun downloadUrlToDevice(url: String?, suggestedFilename: String?, mimeType: String?) {
            if (url.isNullOrBlank()) return
            downloadPairedUrlBytes(url, suggestedFilename, mimeType, viaShare = false)
        }
    }

    override fun onDestroy() {
        tts?.shutdown()
        try {
            mediaRecorder?.release()
        } catch (_: Exception) {}
        mediaRecorder = null
        cleanupAudioTempFile()
        cleanupCameraTempFile()
        webView?.destroy()
        webView = null
        super.onDestroy()
    }
}

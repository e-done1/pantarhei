# Keep WebView JS interface methods intact
-keepclassmembers class com.pantarhei.companion.MainActivity$CompanionJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# Proguard rules for LedgerSheet
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class ug.ledgersheet.app.** { *; }

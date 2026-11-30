# খাদ্যশস্য বরাদ্দ ও বিতরণ ব্যবস্থাপনা (Android App)

Capacitor + GitHub Actions দিয়ে HTML ওয়েব অ্যাপ (`www/index.html`) থেকে Android APK তৈরি হয়।

## APK তৈরির ধাপ
1. GitHub-এ নতুন Repository খুলুন (যেমন `khadyoborad-app`)।
2. এই জিপ আনজিপ করে ভেতরের সব ফাইল ও ফোল্ডার (লুকানো `.github` সহ) Repository-তে আপলোড করুন।
3. **Actions** ট্যাবে "Build Android APK" নিজে থেকেই চলবে (৫–১০ মিনিট)।
4. শেষ হলে রানটি খুলে নিচে **Artifacts** থেকে `Khadyoborad-App-APK` ডাউনলোড করুন, আনজিপ করলে `app-debug.apk` পাবেন।

## অ্যাপ আপডেট করতে
`www/index.html` বদলে commit করলেই নতুন APK বিল্ড হবে।

# THEESKAPOOO Shop 0.4 for Android

The supervised pilot uses Android 8.0 or later (API 26, target 35). Install only **THEESKAPOOO-Shop.apk** from the trusted build folder after comparing its SHA-256 checksum. It supersedes the old diagnostic APK. Keep Play Protect enabled and follow the shop's installation policy. This is a locally signed build without Play Store review.

Open **Printer setup → Find printers** to test without customer data. For orders, sign in and choose **Open order desk → Connect this phone**. Test your printer after pairing. See [setup and compatibility](../PRINTING.md). The shop web interface needs a current Android System WebView and internet connection.

Run `powershell.exe -NoProfile -File .\android-helper\build.ps1` from the project root with the Android 35 platform and Build Tools in the layout described by the script. Set the SDK and Java roots if necessary. Keep `private/` and all signing credentials outside Git. Back up the signing key privately. Only the signed APK may be transferred.

Run `javac -d android-helper/build android-helper/src/in/techtitans/printbridge/Ipp.java android-helper/tests/IppTest.java` and `java -cp android-helper/build IppTest` for the local protocol tests. These cover endpoint restrictions, redirects, settings, rejected capabilities, invalid responses and an isolated loopback Validate-Job. They do not contact real printers.

The packaged manifest declares INTERNET only. The private file provider grants temporary access to the selected app. The APK has no accessibility service, custom PrintService, vendor SDK, USB host access or printer-password store. Installation, discovery, Android print services and real sheets still need a supervised hardware test.

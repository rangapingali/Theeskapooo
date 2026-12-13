# THEESKAPOOO Print for Android

The supervised pilot uses Android 8.0 or later (API 26, target 35). Install only **THEESKAPOOO-Shop.apk** from the trusted build folder after comparing its SHA-256 checksum. It supersedes the old diagnostic APK. Keep Play Protect enabled and follow the shop's installation policy. This is a locally signed build without Play Store review.

Open the shop order desk and follow [pairing, printing and safe cancellation](../PRINTING.md). Android Print is the default. Enable a trusted service in Android's printing settings. The helper uses the system picker, can discover secure IPPS printers on the LAN, and can share a prepared PDF with a trusted manufacturer app. If the matching printer or certificate is unavailable, use Android Print or the manual workflow. No printer credentials are required.

Run `powershell.exe -NoProfile -File .\android-helper\build.ps1` from the project root with the Android 35 platform and Build Tools in the layout described by the script. Set the SDK and Java roots if necessary. Keep `private/` and all signing credentials outside Git. Back up the signing key privately. Only the signed APK may be transferred.

Run `javac -d android-helper/build android-helper/src/in/techtitans/printbridge/Ipp.java android-helper/tests/IppTest.java` and `java -cp android-helper/build IppTest` for the local protocol tests. These cover endpoint restrictions, redirects, settings, rejected capabilities, invalid responses and an isolated loopback Validate-Job. They do not contact real printers.

The packaged manifest declares INTERNET only. The private file provider grants temporary access to the selected app. The APK has no accessibility service, custom PrintService, vendor SDK, USB host access or printer-password store. Installation, discovery, Android print services and real sheets still need a supervised hardware test.

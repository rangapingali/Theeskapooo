# Shop printing rollout

Download the [complete pilot kit](downloads/printing-0.3/THEESKAPOOO-Pilot.zip) or choose the [Android APK](downloads/printing-0.3/THEESKAPOOO-Shop.apk) or [Windows bridge](downloads/printing-0.3/ShopBridge.exe). On GitHub, select **Download raw file**. Compare the saved file with its [SHA-256 checksum](downloads/printing-0.3/SHA256.txt). The APK is locally signed and the Windows executable is unsigned. Keep device security protections enabled. Physical printer tests are pending.

1. Deploy the server and web changes together. The clients use the HTTPS Render site. Keep the existing browser-to-printer-app workflow available during rollout.
2. Install the [Android shop helper](android-helper/README.md) or start the [Windows bridge](bridge/README.md). Use only the new pilot builds.
3. Pair using **Order desk → Print devices**. Review an order and select **Print with a paired device**. Choose the physical printer locally.
4. Run the [compatibility and safety checklist](PRINTING.md) with synthetic documents before printing customer files.

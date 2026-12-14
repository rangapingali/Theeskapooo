# THEESKAPOOO shop printing pilot 0.4

Start with the [short setup guide](NEXT_PRINTING_STEPS.md). Replace older builds before using the new desk. The APK opens the HTTPS shop sign-in page on theeskapooo.onrender.com. It only accepts print requests on the order desk after a tap. Pairing binds one phone to the current operator and shop. Use **Print from → Manage devices → Revoke** before changing accounts or retiring a device. This prevents new downloads, but cannot recall an already released file.

## One Print button

- **Android** — Link the phone from the order desk. Test a printer after linking. The phone discovers local secure IPPS services on private IPv4 addresses, ports 631 and 443. A test sheet, trusted matching TLS certificate, pinned printer identity, direct A4 PDF, colour and side support and successful Validate-Job are required for direct printing. A new pairing clears previous printer choices. If the printer changes, repeat setup.
- **Android fallback** — Android printing uses the installed print services. Confirm the destination and settings. To use a manufacturer app instead, choose **Find through Android printing → Printer app** during setup. Choose only a trusted PDF receiver. It may keep a copy. A failed direct submission never triggers a second automatic send.
- **Windows USB** — Open the order desk in a browser on the laptop and choose **Print**. The prepared PDF opens in the browser viewer. Use the viewer's printer icon, select the USB printer and verify A4, 1 copy, all pages and the requested sides. If the browser PDF viewer is disabled, save the prepared PDF, print it and delete the local copy afterwards. No Windows bridge is needed.
- **Windows bridge (optional)** — [Select an approved driver once per session](bridge/README.md). Choose that PC under **Print from** on the phone or in the browser. The running bridge checks for one assignment every five seconds for up to eight hours. It pauses on errors. Withdraw a waiting job before restarting if unsure.
- **Browser only** — Print opens the prepared PDF in a viewer or prepares a share on mobile. Tap the same button again to choose a trusted app when prompted. Use the browser for manual jobs outside the native workflow.

The prepared PDF incorporates range, layout, orientation, copies, collation and blank backs between duplex sets. In the receiving app use **A4, 1 copy, all pages and one page per side**. Match colour and binding. For Wi-Fi Direct use a supported service and maintain internet connectivity for order authorisation. Verify actual funds independently for self-declared payments. A checkbox is not bank confirmation.

## Control and privacy

- Use **Withdraw request** before the device claims the PDF. A request expires after three minutes. After a claim, stop a job using the relevant OS queue, printer controls or printer app. Always check for partial output. A failed or cancelled dialog can leave a claimed job blocked. There is no automatic resend or automatic ready status.
- **Waiting** means no PDF has been released. **Download authorised** means release was committed and receipt may be unknown. **Handoff** means a dialog or chooser opened. **Submitted** means a software submission was accepted. **Unknown** requires inspection. If handoff or printing failed, check the printer queue and sheets before any supervised manual fallback. Manual printing cannot be deduplicated by the server.
- The server checks the verified operator, shop, assigned device, active order, payment policy, file version and ticket. Codes, device secrets and tickets have separate purposes. The database stores hashes of these credentials. A Windows device may request only its own explicitly assigned pending job. Receipt reporting has a five-minute window after a claim. Report failures never trigger resubmission.
- Device limits are 25 MiB input, 50 MiB prepared, 1,000 source pages, 2,000 output pages including spacers and 100 copies. At least 20 copies or 100 printed sides requires confirmation. One Windows request can wait per PC. Only one device conversion is admitted at a time per server process. For larger files use supervised manual review. Never silently split or repeat an order.
- The server pins storage versions and compares SHA-256 for new uploads before preparation. The Android and Windows clients check the prepared digest over HTTPS. The helper unlinks its temporary seekable PDF before writing and expires share access after two minutes. The Windows bridge renders in memory. The app stores no printer passwords. Do not log authorization headers, device credentials, document names, pairing codes or file contents.
- Server documents are scheduled for deletion on collection, with retries at startup and every 15 minutes while running. Cancelled orders and abandoned uploads become eligible after 24 hours. Active orders retain files. Approved shop catalog entries have a separate lifetime. Browser downloads, third-party apps, OS spools, printer disks and backups are outside this cleanup. Avoid manual downloads, disable retained jobs and use only trusted services on a private network. Enforce encrypted printer transport through OS/driver policy where required. The app cannot guarantee encryption for third-party services.
- No printer private key, accessibility service, credentials, remote control or firmware commands are required. A missing IPPS certificate or a 307 redirect is a reason to use Android Print or the existing printer app. Do not disable certificate validation.

## Compatibility record

| Model | Connection and platform | Settings and field evidence |
| --- | --- | --- |
| KYOCERA TASKalfa MZ3200i | Shop LAN, Android version unknown, KYOCERA Print 3.7.2.251001 | Shop photos show selection and preferences. Suggested for larger B&W A4 jobs. Verify A4 because the photographed app showed Letter. Direct IPPS and Android service output unverified. |
| KYOCERA TASKalfa 3212i | Shop LAN, Android version unknown, same app | Suggested for smaller B&W jobs. Earlier HTTP 307 did not confirm an IPP endpoint. Test A4, duplex and orientation. |
| Canon PIXMA G3770 | Wi-Fi, Android version unknown, Canon PRINT 4.0.0, G3070 series display | Colour A4 PDF. Staff turn the paper for duplex. Campus colour duplex stays manual. No verified direct PDF path. |
| Brother HL-L2321D | USB to Windows, installed Brother driver required | Verify A4 monochrome and both duplex edges through the browser PDF viewer. The optional bridge is not required. No direct Android USB claim. |
| Other models | Android API 26+ or Windows x64 | A model is eligible only through a working installed service, a tested secure IPP path or an approved driver. Verify each exact combination. |

No physical hardware result is certified by the automated tests. Record shop, make/model, firmware, OS build, print service or driver and version, connection, date, tester, and observed result for each setting. Leave customer details and credentials out of the report.

### On-site acceptance

1. Send a one-page test with corner borders, then a tall PNG. Verify all edges and no filename. Compare the desk preview and physical paper.
2. Use a five-page numbered PDF, range 2–4, two copies, then two-up and four-up. Verify page sequence, count, margins and duplex blanks. Test portrait and landscape with both turning edges. Test a colour PDF on the Canon separately.
3. Withdraw a waiting test, reject a large job, simulate an offline printer before submission and check an interrupted handoff. Do not resubmit if the queue is uncertain. Revoke a test device and confirm its old request cannot download.
4. Check that the app and receiver leave no accessible customer files after the configured cleanup. Verify shop isolation with two test operators before expanding the pilot.

## Integration decisions and evidence

The job manifest carries printer-independent settings. Android has separate adapters for the [system print framework](https://developer.android.com/reference/android/print/PrintManager), private IPPS and expiring content sharing. Existing [PrintService providers](https://developer.android.com/reference/android/printservice/PrintService) supply drivers. Building a competing system-wide service would add privileges without supplying missing drivers. [Mopria](https://mopria.org/print-from-android) and Wi-Fi Direct depend on the installed service and printer. Direct discovery uses [Android DNS-SD](https://developer.android.com/reference/android/net/nsd/NsdManager) for secure services only. [IPP Everywhere](https://www.pwg.org/ipp/everywhere.html) does not guarantee direct PDF acceptance. The direct adapter implements a subset of [IPP operations](https://www.rfc-editor.org/rfc/rfc8011.html) and has no IPP Everywhere certification.

[Android USB Host](https://developer.android.com/develop/connectivity/usb/host) gives device access, without supplying a universal print driver. No supported OTG combination was verified, so the helper requests no USB permissions. Use a Windows PC with a tested installed driver for USB.

| Vendor | Evidence and decision |
| --- | --- |
| Brother | Check the [official mobile SDK supported printer list](https://support.brother.com/g/s/es/htmldoc/mobilesdk/overview/supported-printer.html). No verified Android HL-L2321D integration. |
| Epson | The [ePOS SDK](https://download4.epson.biz/sec_pubs/pos/reference_en/technology/epson_epos_sdk.html) covers point-of-sale applications. It does not establish support for arbitrary A4 printers. |
| HP | [HP Print Service Plugin](https://support.hp.com/us-en/document/ish_1870466-1870510-16) is a system-service option on compatible devices. |
| KYOCERA | [Mobile Print documentation](https://www.kyoceradocumentsolutions.com/support/mobileprint/index.html) supports the manual app workflow. No verified settings injection contract. |
| Canon | [G3770 product details](https://in.canon/en/consumer/pixma-g3770/black/product) and the observed Canon PRINT workflow support a supervised pilot. |
| Ricoh | [Ricoh support](https://kb.gsd.ricoh.com/) should confirm the exact device and licensed integration before adding an adapter. |

No proprietary SDK is included or redistributed. For any future adapter, require written evidence of supported OS/model, document formats, allowed commercial use, licence terms and redistribution rights, plus tests for capabilities, validation, confirmation, submission, status and cancellation. Do not infer a public API from an installed app.

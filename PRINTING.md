# THEESKAPOOO shop printing pilot

## Before using real orders

Deploy the updated Node server and web assets together over HTTPS. Both native clients are built for https://theeskapooo.onrender.com and use the existing account and shop registry. An older server cannot pair these clients. Update any older Android helper before testing. The regular order desk and manufacturer app sharing still work independently of pairing. Never open a printer port to the internet.

1. Sign in to the correct shop. On **Order desk → Print devices**, enter a recognizable device name and choose **Get pairing code**.
2. Enter the displayed shop ID and one-use code in the helper or bridge within three minutes. A new code replaces the previous code for that operator. Choose **Refresh devices** on the desk and compare the eight-character device ID with the helper. Revoke any unfamiliar device.
3. Use a synthetic order first. Open a paid order, review the file and choose **Print with a paired device**. Choose the phone or PC. Confirm the customer's presence for a counter payment. Check actual funds independently for self-declared payments. A checkbox does not establish receipt.
4. Follow the destination instructions below. **Check status** reports the last known software step. Inspect all sheets before marking ready. Use the existing handover process only after collection.
5. Before retiring, replacing or re-pairing a device, choose **Revoke** for the old device on the desk. This also works during storage outages if the account and order database are available. Remove local app data on a retired device. Revocation cannot recall a file already released to a print service.

## Destinations

| Destination | What staff do | What is checked |
| --- | --- | --- |
| Android Print | From the paired phone tap **Print with Android helper → Open helper & review → Android Print / Mopria → Print**. Confirm in Android. | Android offers enabled print services and their printers. Check A4, colour, orientation and duplex again in preview. Drivers can change the defaults. |
| Direct IPPS | In the helper use **Find secure printers nearby** or enter an approved IPPS address. **Test and register printer** reads capabilities without printing. Select the saved address when reviewing a job and confirm. | The helper requires a trusted certificate matching the private IPv4 address on port 631 or 443, an accepting printer, A4, PDF, requested sides and colour, and successful strict Validate-Job. No redirects or plain HTTP printer submissions. |
| Manufacturer app | Use **Prepare for …** in the browser and choose the trusted app, or choose **Share with a trusted printer app** in the helper. Select the physical printer and confirm there. | The receiving app decides whether it can open a PDF and may retain it. If it cannot open a streamed file, try Android Print. |
| Windows USB or network | Select **Send to Windows bridge**. On that PC press Enter, match the order and file, select the approved queue by number, and type PRINT or PRINT LARGE. | The bridge lists installed Windows queues with IPP drivers first. It checks A4, colour and requested duplex and screens out offline, retained-job and common file-output queues. Staff must verify the driver, physical destination, availability and privacy settings. |

The prepared PDF incorporates range, layout (1, 2 or 4 per side), orientation, copies, collation and blank backs between duplex sets. In every receiving app use **A4, 1 copy, all pages and one page per side**. Verify the physical colour and binding direction. The desk's model suggestion is advisory. The operating system, helper or vendor app makes the final selection. For Wi-Fi Direct, use the supported Android service or manufacturer app. Maintain internet connectivity for order authorisation. If connecting to a printer drops internet, load the Android dialog or handoff while online first and verify that the service can switch networks.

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
| Brother HL-L2321D | USB to Windows, installed Brother driver required | Prior home testing used the retired bridge. Verify A4 monochrome and both duplex edges with this bridge. No direct Android USB claim. |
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

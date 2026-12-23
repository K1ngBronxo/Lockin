First iPhone build of Lock in, tuned for iPhone 11 and up. The IPA is **unsigned**.

**New**
- Liquid Glass tab bar, buttons, switches and sheets. Pick Clear, Frosted or Off in Settings. iOS 26 and 27 use Apple's own glass, older versions use a close match.
- Five accent colors and five terminal color themes, and the terminal now shows real colors.
- Lock with Face ID, reconnect by itself, keep the screen on.
- Native SSH for iPhone: files, shells, transfers and port previews.

**Install**
1. Download the `.ipa` below.
2. Sign and install it with AltStore, SideStore or Sideloadly.
3. On first launch allow local network access if your server is at home.

Needs iOS 15.1 or later. With a free Apple ID the app has to be re-signed every 7 days.

The app does not check SSH host keys, so only connect over networks you trust. There is no Android build in this release, use v2.0.0 for that.

Includes libssh2 (BSD-3-Clause, notice in `modules/lockin-ssh/ios/vendor/libssh2/COPYING`) and OpenSSL (Apache-2.0).

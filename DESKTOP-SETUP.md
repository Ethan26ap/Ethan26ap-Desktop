# UG Online Produce Store lite desktop app (Windows 10/11, 64-bit)

## Install
1. Run `LedgerSheet-Setup.exe`. It is not code-signed, so Windows may warn you: More info > Run anyway.
   If you installed an earlier UG Online Produce Store setup, open it online once so it uploads its changes, then uninstall it.
2. Connect to the internet and sign in. Set an Offline Unlock PIN.
3. Signing out now locks the app. Unlock with your PIN or password, online or offline, and keep working.

The app runs in its own window. It needs the Microsoft Edge WebView2 Runtime, which Windows 11 and most Windows 10 computers already have.
If you used the previous lite setup, open it online once before installing this one, so its changes upload.
Changes made offline are stored on the computer and upload when the internet returns. Keep the app open for a minute after reconnecting.

If two devices change the same item while one is offline, one stock quantity can overwrite the other.
Sell from one device while offline, and count stock after reconnecting.

## Updates from AI Studio and GitHub (one-time setup)
1. In AI Studio open Settings > GitHub and link your repository.
2. Unzip `LedgerSheet-desktop-source.zip` and upload its contents, including the `.github` folder, to that repository.
   First make sure nothing changed in AI Studio since you downloaded your zip.
3. In AI Studio, pull from GitHub, so that AI Studio keeps the desktop files.
4. In GitHub, open Actions and check that "Build desktop setup file" succeeds.
5. Download `LedgerSheet-Setup.exe` from Releases and run it once. Your data stays.

After that: change the app in AI Studio > push to GitHub > GitHub builds it >
the desktop app downloads it (checked at start and hourly) and uses it after you close and reopen it.

The repository must be public for updates to download, so anyone can see the code. Never commit passwords or `.env` files.

## Not included in the lite app
The AI assistant and the map address lookup. Use the online app for those.
Google Gmail/Drive/Calendar features are untested in the desktop window, and Google sign-in may be refused there. Use email and password.

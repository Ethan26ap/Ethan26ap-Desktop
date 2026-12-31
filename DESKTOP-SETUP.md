# LedgerSheet desktop app (Windows 10/11, 64-bit)

## Install
1. Run `LedgerSheet-Setup-1.0.0.exe`. It is not code-signed, so Windows may warn you: More info > Run anyway.
2. Connect to the internet and sign in with **email and password**, with offline sign-in ("remember") ticked.
3. Set an Offline Unlock PIN.
4. Signing out now locks the app. Unlock with your PIN or password, with or without internet, and keep working.

Changes made offline are stored on the computer and upload to the same database as the online app when the internet returns.
Keep the app open for a minute after reconnecting.

**Stock warning:** if two devices change the same item while one is offline, the later upload can overwrite the other's quantity.
Sell from one device while offline, and count stock after reconnecting.

## Updates from AI Studio and GitHub (one-time setup)
1. In AI Studio open Settings > GitHub and link your repository.
2. Unzip `LedgerSheet-desktop-source.zip` and upload its contents, including the `.github` folder, to that repository.
   It is your app plus the desktop files, so first make sure nothing changed in AI Studio since you downloaded your zip.
3. In AI Studio, **pull** from GitHub, so that AI Studio has the desktop files too.
4. In GitHub open Actions and check that "Build desktop installer" succeeds. The installer appears under Releases.
5. Uninstall the first copy (your data stays) and install the one from Releases.

After that: change the app in AI Studio > push to GitHub > GitHub builds it (allow several minutes) >
the desktop app downloads it (checked at start and hourly) and installs it when you close the app.

- The repository must be **public** for the app to download updates. That makes your code visible to anyone.
  Do not commit passwords or `.env` files.
- The workflow runs on the `main` branch.

## AI assistant and maps
Menu (press Alt) > LedgerSheet > Open settings folder, edit `.env`, add your keys and restart.
These need the internet. For the map view, also add a GitHub Actions secret named `VITE_GOOGLE_MAPS_API_KEY`.

## Known limits
- Google sign-in and the Gmail/Drive/Calendar features may be refused inside a desktop window. Use the web app for those.
- A first sign-in on a computer needs internet.

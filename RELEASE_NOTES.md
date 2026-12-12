# TEM Workbench — dependency repair

- Add **Repair dependencies…** to the Windows and macOS launchers and update window. Repair is available even when missing packages prevent the analysis server from starting or the app is already up to date.
- Build and validate a fresh Python environment for the installed version before switching the launcher and restarting. Keep application code, studies, images and settings unchanged; retain the previous environment if preparation fails and restore it if activation fails.
- Repair does not require Git or a successful GitHub release check. Internet access is needed to download Python packages.
- Make missing/incompatible dependency errors identify the package and direct users to **Repair dependencies…** or the installer.

Use **Check for updates → Install update and restart** to receive this release. If dependencies subsequently prevent startup, choose **Repair dependencies…** in the launcher.

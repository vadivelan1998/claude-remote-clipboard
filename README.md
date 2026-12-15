# Claude Remote Clipboard

Paste screenshots and dictated text into Claude Code or Codex CLI running in the VS Code integrated terminal over Remote SSH. Install the extension on the same desktop where you copy screenshots or dictate.

## Install

1. In desktop VS Code, open the Command Palette and run **Extensions: Install from VSIX…**. Download `claude-remote-clipboard-0.1.2.vsix` from [GitHub Releases](https://github.com/vadivelan1998/claude-remote-clipboard/releases), select the file, and install it on the local side if VS Code asks. Reload the Remote SSH window.
2. Connect with Microsoft's **Remote - SSH** extension. Open a trusted project folder on the Linux SSH host and start `claude` or `codex` in the integrated terminal.
3. If desktop VS Code runs on Ubuntu, install `wl-clipboard` on Wayland or `xclip` on X11. For example, run `sudo apt install wl-clipboard` in a local Wayland terminal. macOS and Windows use their built-in clipboard tools.

## Paste screenshots

Copy a screenshot, focus the terminal, and press **Ctrl+V** on Linux or Windows, or **Cmd+V** on macOS. In a VS Code Remote SSH terminal, the extension uses desktop clipboard text when available and reads a screenshot when the clipboard contains an image. You can run **Claude Clipboard: Paste from Desktop Clipboard into Remote Terminal** to invoke this behavior directly.

If the clipboard offers both text and an image, use **Claude Clipboard: Paste Screenshot into Remote Terminal** to select the image. This command is also available in the terminal context menu and through **Ctrl+Shift+Alt+V** on Linux and Windows or **Cmd+Shift+Option+V** on macOS.

The extension pastes the absolute path as a single terminal paste event. Codex recognizes the path as an image attachment when the active model accepts image input. Claude Code can use the pasted path in your prompt. Add your question and press Enter when ready.

The screenshot is read only when you invoke the command. The extension sends it through the current VS Code Remote SSH connection and writes it outside the workspace in a randomly named, owner-only directory under `/tmp` or `/var/tmp` on the SSH host. The extension has no telemetry or upload endpoint. The screenshot stays on the SSH host until you remove it or the host cleans its temporary files.

On Linux, use a screenshot tool that puts PNG data on the clipboard. Screenshots are limited to 16 MiB and 40 megapixels. Codex's built-in image shortcuts can produce `X11 server connection timed out` because they read the clipboard from the SSH host. In that case, invoke the extension from the Command Palette to test the desktop clipboard path directly.

If you customized `terminal.integrated.commandsToSkipShell`, add `claudeRemoteClipboard.paste` and `claudeRemoteClipboard.pasteImage` to your existing list. VS Code's `terminal.integrated.sendKeybindingsToShell` setting can also send paste shortcuts to the SSH host when enabled. The Command Palette works independently of these settings. Disable **Claude Clipboard: Route Standard Paste** if you use the original `Ctrl+V` key in remote shells or terminal applications.

## Paste dictation

Keep the terminal focused when dictating with Superwhisper. The standard paste shortcut uses VS Code's terminal paste when the desktop clipboard contains text. If you have the transcript copied to your desktop clipboard, you can also run **Claude Clipboard: Paste Text into Terminal** or use **Ctrl+Shift+V** on Linux. Text uses VS Code's normal multiline paste behavior.

If Superwhisper's automatic paste hits Claude Code's image shortcut, copy the transcript from Superwhisper and paste it using the terminal shortcut above.

## Build from source

Use Node.js 22 or newer and run:

```bash
npm ci
npm test
npm run package
```

The generated VSIX can be shared directly with your team. The dependency lockfile is included in the source distribution, and the extension has no npm runtime dependencies.

## License

[MIT](LICENSE)

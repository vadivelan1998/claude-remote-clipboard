import { randomUUID } from "node:crypto";
import { posix } from "node:path";
import * as vscode from "vscode";
import { readClipboardPng } from "./clipboard";

const TASK_TYPE = "claude-remote-clipboard";
const TASK_TIMEOUT_MS = 30_000;

function prepareRemoteDirectory(folder: vscode.WorkspaceFolder, directory: vscode.Uri, requestId: string): Promise<void> {
  const task = new vscode.Task(
    { type: TASK_TYPE, requestId },
    folder,
    "Prepare private screenshot directory",
    "Claude Clipboard",
    new vscode.ProcessExecution("/bin/mkdir", ["-m", "700", "--", directory.path], { cwd: "/" }),
    [],
  );
  task.presentationOptions = {
    echo: false,
    reveal: vscode.TaskRevealKind.Never,
    focus: false,
    panel: vscode.TaskPanelKind.Dedicated,
    showReuseMessage: false,
    close: true,
  };

  return new Promise((resolve, reject) => {
    let activeTask: vscode.TaskExecution | undefined;
    let expired = false;
    const subscription = vscode.tasks.onDidEndTaskProcess(({ execution, exitCode }) => {
      const { type, requestId: completedId } = execution.task.definition;
      if (type !== TASK_TYPE || completedId !== requestId) return;
      clearTimeout(timeout);
      subscription.dispose();
      if (exitCode === 0) resolve();
      else reject(new Error("Could not create an owner-only screenshot directory on the SSH host."));
    });
    const timeout = setTimeout(() => {
      expired = true;
      subscription.dispose();
      activeTask?.terminate();
      reject(new Error("The SSH host did not finish preparing the screenshot directory. Check the connection and try again."));
    }, TASK_TIMEOUT_MS);

    void Promise.resolve(vscode.tasks.executeTask(task)).then((execution) => {
      activeTask = execution;
      if (expired) execution.terminate();
    }).catch(() => {
      clearTimeout(timeout);
      subscription.dispose();
      reject(new Error("Could not start the VS Code task for the screenshot directory. Check Workspace Trust and the SSH connection."));
    });
  });
}

function pathIsInsideWorkspace(target: string, folders: readonly vscode.WorkspaceFolder[], authority: string): boolean {
  return folders.some(({ uri }) => {
    if (uri.scheme !== "vscode-remote" || uri.authority !== authority) return false;
    const relative = posix.relative(uri.path, target);
    return relative === "" || (relative !== ".." && !relative.startsWith("../"));
  });
}

async function pasteImage(terminal: vscode.Terminal): Promise<void> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const folder = folders.find(({ uri }) => uri.scheme === "vscode-remote" && uri.authority.startsWith("ssh-remote+"));
  if (vscode.env.remoteName !== "ssh-remote" || !folder) {
    throw new Error("Open a folder in a VS Code Remote SSH window and start Claude Code or Codex CLI in its integrated terminal.");
  }
  if (!vscode.workspace.isTrusted) {
    throw new Error("This screenshot command needs a trusted SSH workspace to create an owner-only directory on the host.");
  }

  const requestId = randomUUID();
  const directoryPath = ["/tmp", "/var/tmp"]
    .map((root) => `${root}/claude-clipboard-${requestId}`)
    .find((target) => !pathIsInsideWorkspace(target, folders, folder.uri.authority));
  if (!directoryPath) throw new Error("Open a project folder that does not contain the SSH host's temporary directories.");

  const image = await readClipboardPng();
  const directory = folder.uri.with({ path: directoryPath, query: "", fragment: "" });
  const file = vscode.Uri.joinPath(directory, "screenshot.png");
  await prepareRemoteDirectory(folder, directory, requestId);
  try {
    if (terminal.exitStatus) throw new Error("The terminal closed before the screenshot could be pasted.");
    await vscode.workspace.fs.writeFile(file, image);
    if (terminal.exitStatus) throw new Error("The terminal closed before the screenshot could be pasted.");
    // Codex attaches a readable image path when the terminal delivers it as one paste event.
    terminal.sendText(`\x1b[200~ ${file.path} \x1b[201~`, false);
  } catch (error) {
    await vscode.workspace.fs.delete(directory, { recursive: true, useTrash: false }).then(undefined, () => undefined);
    throw error;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  let writingImage = false;
  const pasteClipboard = async (preferText: boolean): Promise<void> => {
    const terminal = vscode.window.activeTerminal;
    if (!terminal) {
      void vscode.window.showErrorMessage("Focus the VS Code terminal running Claude Code or Codex CLI first.");
      return;
    }

    try {
      if (preferText && await vscode.env.clipboard.readText()) {
        // Keep VS Code's native paste behavior, including its multiline paste safeguards.
        if (vscode.window.activeTerminal === terminal) {
          await vscode.commands.executeCommand("workbench.action.terminal.paste");
        }
        return;
      }

      if (writingImage) return;
      writingImage = true;
      try {
        await pasteImage(terminal);
        vscode.window.setStatusBarMessage("Screenshot pasted from desktop clipboard", 4000);
      } finally {
        writingImage = false;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to paste from the desktop clipboard.";
      void vscode.window.showErrorMessage(`Claude Clipboard could not paste. ${message}`);
    }
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("claudeRemoteClipboard.paste", () => pasteClipboard(true)),
    vscode.commands.registerCommand("claudeRemoteClipboard.pasteImage", () => pasteClipboard(false)),
    vscode.commands.registerCommand("claudeRemoteClipboard.pasteText", async () => {
      if (!vscode.window.activeTerminal) {
        void vscode.window.showErrorMessage("Focus a VS Code terminal before pasting text.");
        return;
      }
      await vscode.commands.executeCommand("workbench.action.terminal.paste");
    }),
  );
}

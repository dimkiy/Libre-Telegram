package org.telegram.ui;

import org.telegram.messenger.AndroidUtilities;
import org.telegram.messenger.FileLoader;
import org.telegram.messenger.LibrePluginFile;
import org.telegram.messenger.MessageObject;
import org.telegram.messenger.NotificationCenter;
import org.telegram.messenger.Utilities;
import org.telegram.tgnet.TLRPC;
import org.telegram.ui.ActionBar.BaseFragment;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.util.WeakHashMap;

/** Only runs in response to an explicit document tap. Never executes attachment content. */
public final class LibreAttachment implements NotificationCenter.NotificationCenterDelegate {
    private static final WeakHashMap<BaseFragment, LibreAttachment> pending = new WeakHashMap<>();
    private final BaseFragment host;
    private final MessageObject message;
    private final TLRPC.Document document;
    private final String key;
    private final NotificationCenter center;
    private final Runnable timeout = this::close;
    private final Runnable ordinary;
    private boolean reading;

    private LibreAttachment(BaseFragment host, MessageObject message, Runnable ordinary) {
        this.host = host;
        this.message = message;
        this.ordinary = ordinary;
        document = message.getDocument();
        key = FileLoader.getAttachFileName(document);
        center = NotificationCenter.getInstance(message.currentAccount);
    }

    public static boolean eligible(MessageObject m) {
        if (m == null || m.type != MessageObject.TYPE_FILE || m.isSending() || m.isSendError()
                || (m.hasMediaSpoilers() && !m.isMediaSpoilersRevealed)) return false;
        TLRPC.Document d = m.getDocument();
        return d != null && (LibrePluginFile.matches(m.getDocumentName())
                || LibrePluginFile.canInspect(m.getDocumentName(),d.size));
    }

    // For a download tap the caller retains its own transfer, progress and cancellation UI.
    // For an already downloaded file, ordinary opens it normally if it is not a plugin.
    public static boolean open(BaseFragment host, MessageObject message, Runnable ordinary) {
        if (host == null || !eligible(message) || host.getCurrentAccount() != message.currentAccount) return false;
        LibreAttachment last = pending.get(host);
        if (last != null) last.close();
        if (LibrePluginFile.matches(message.getDocumentName())) {
            host.presentFragment(LibreExtensionsActivity.fromChat(message));
            return true;
        }
        LibreAttachment task = new LibreAttachment(host,message,ordinary);
        pending.put(host,task);
        AndroidUtilities.runOnUIThread(task.timeout,45000);
        if (ordinary == null) {
            task.center.addObserver(task,NotificationCenter.fileLoaded);
            task.center.addObserver(task,NotificationCenter.fileLoadFailed);
            return false;
        }
        task.read(null);
        return true;
    }

    private void close() {
        if (pending.get(host) == this) pending.remove(host);
        center.removeObserver(this,NotificationCenter.fileLoaded);
        center.removeObserver(this,NotificationCenter.fileLoadFailed);
        AndroidUtilities.cancelRunOnUIThread(timeout);
    }

    @Override public void didReceivedNotification(int event,int account,Object... args) {
        if (account != message.currentAccount || args.length == 0 || !key.equals(args[0]) || reading) return;
        if (event == NotificationCenter.fileLoadFailed) close();
        else read(args.length>1 && args[1] instanceof File ? (File)args[1] : null);
    }

    private void read(File downloaded) {
        reading = true;
        String local = message.isOutOwner() ? message.messageOwner.attachPath : null;
        Utilities.globalQueue.postRunnable(() -> {
            String src = null;
            try {
                FileLoader loader = FileLoader.getInstance(message.currentAccount);
                File file = downloaded != null ? downloaded : loader.getPathToAttach(document);
                if (!file.isFile()) file = loader.getPathToAttach(document,true);
                if (!file.isFile() && local != null && !local.isEmpty()) file = new File(local);
                try (FileInputStream input = new FileInputStream(file)) {
                    String text = LibrePluginFile.read(input);
                    if (LibrePluginFile.looksLikePlugin(text)) src = text;
                }
            } catch (IOException | RuntimeException ignored) {
                // Keep non-UTF8 and unrelated documents on the original path.
            }
            String plugin = src;
            AndroidUtilities.runOnUIThread(() -> {
                if (pending.get(host) != this) return;
                close();
                if (host.getParentActivity() == null || host.isPaused()
                        || host.getCurrentAccount() != message.currentAccount) return;
                if (plugin != null) {
                    host.presentFragment(LibreExtensionsActivity.fromSource(message, plugin));
                } else if (ordinary != null) {
                    ordinary.run();
                }
            });
        });
    }
}

package com.prakiva.app;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;

/** Private staging survives activity recreation without putting document bytes in a Bundle. */
final class DocumentExportStore {
    static final int MAX_DOCUMENT_BYTES = 16 * 1024 * 1024;
    static final long RETENTION_MS = 24 * 60 * 60 * 1000L;
    private final File directory;

    DocumentExportStore(File directory) { this.directory = directory; }

    String stage(byte[] bytes) throws IOException {
        if (bytes.length == 0 || bytes.length > MAX_DOCUMENT_BYTES) throw new IOException("Document must contain 1 byte to 16 MiB");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Private export storage is unavailable");
        String token = UUID.randomUUID().toString() + ".bin";
        File file = file(token);
        if (!file.createNewFile()) throw new IOException("Could not create private export file");
        try (FileOutputStream output = new FileOutputStream(file)) {
            output.write(bytes);
            output.getFD().sync();
        } catch (IOException error) {
            file.delete();
            throw error;
        }
        return token;
    }

    long copy(String token, OutputStream output) throws IOException {
        File file = file(token);
        long expected = file.length();
        if (!file.isFile() || expected == 0 || expected > MAX_DOCUMENT_BYTES) throw new IOException("Staged document is unavailable; prepare and save it again");
        long copied = 0;
        try (FileInputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                copied += count;
                if (copied > MAX_DOCUMENT_BYTES) throw new IOException("Document exceeds export limit");
                output.write(buffer, 0, count);
            }
        }
        if (copied != expected) throw new IOException("Document changed during export");
        return copied;
    }

    void remove(String token) {
        try { file(token).delete(); } catch (IOException ignored) { /* Never resolve an untrusted path. */ }
    }

    void purgeExpired(long now) {
        File[] files = directory.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file.lastModified() < now - RETENTION_MS) remove(file.getName());
        }
    }

    private File file(String token) throws IOException {
        if (token == null || !token.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.bin")) throw new IOException("Invalid export token");
        File file = new File(directory, token).getCanonicalFile();
        if (!directory.getCanonicalFile().equals(file.getParentFile())) throw new IOException("Invalid export location");
        return file;
    }
}

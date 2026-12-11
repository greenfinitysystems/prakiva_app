package com.prakiva.app;

import static org.junit.Assert.*;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class DocumentExportStoreTest {
    @Rule public TemporaryFolder temporary = new TemporaryFolder();

    @Test public void largeDocumentSurvivesStoreRecreationWithOnlyAToken() throws Exception {
        File directory = temporary.newFolder("exports");
        byte[] document = new byte[3 * 1024 * 1024];
        for (int i=0; i<document.length; i++) document[i]=(byte)(i*31);
        String token = new DocumentExportStore(directory).stage(document);
        assertTrue(token.length() < 100);
        // A new helper represents activity/process recreation; no in-memory payload is required.
        DocumentExportStore restored = new DocumentExportStore(directory);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        assertEquals(document.length, restored.copy(token, output));
        assertArrayEquals(document, output.toByteArray());
        restored.remove(token);
        assertThrows(IOException.class, () -> restored.copy(token, new ByteArrayOutputStream()));
    }

    @Test public void rejectsEmptyOversizedMissingAndUntrustedFiles() throws Exception {
        DocumentExportStore store = new DocumentExportStore(temporary.newFolder("exports"));
        assertThrows(IOException.class, () -> store.stage(new byte[0]));
        assertThrows(IOException.class, () -> store.stage(new byte[DocumentExportStore.MAX_DOCUMENT_BYTES+1]));
        for (String token : new String[]{"../report.pdf", "/tmp/report.pdf", "not-a-token", null}) {
            assertThrows(IOException.class, () -> store.copy(token, new ByteArrayOutputStream()));
            store.remove(token); // Invalid cleanup tokens must never delete another path.
        }
    }

    @Test public void failedOutputDoesNotConsumeStagedDataAndCancellationRemovesIt() throws Exception {
        DocumentExportStore store = new DocumentExportStore(temporary.newFolder("exports"));
        String token = store.stage(new byte[]{1,2,3,4});
        assertThrows(IOException.class, () -> store.copy(token, new OutputStream() {
            @Override public void write(int value) throws IOException { throw new IOException("Provider refused write"); }
        }));
        ByteArrayOutputStream retry = new ByteArrayOutputStream();
        assertEquals(4, store.copy(token,retry));
        store.remove(token);
        assertThrows(IOException.class, () -> store.copy(token,retry));
    }

    @Test public void expiryRemovesOnlyOldRecognizedExportTokens() throws Exception {
        File directory = temporary.newFolder("exports");
        DocumentExportStore store = new DocumentExportStore(directory);
        String old = store.stage(new byte[]{1}), fresh = store.stage(new byte[]{2});
        long now = System.currentTimeMillis();
        assertTrue(new File(directory,old).setLastModified(now-DocumentExportStore.RETENTION_MS-1000));
        File unrelated = new File(directory,"unrelated.txt"); assertTrue(unrelated.createNewFile());
        assertTrue(unrelated.setLastModified(now-DocumentExportStore.RETENTION_MS-1000));
        store.purgeExpired(now);
        assertFalse(new File(directory,old).exists());
        assertTrue(new File(directory,fresh).exists());
        assertTrue(unrelated.exists());
    }
}

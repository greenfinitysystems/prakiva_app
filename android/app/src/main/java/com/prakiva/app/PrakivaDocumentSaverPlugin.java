package com.prakiva.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.File;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "PrakivaDocumentSaver")
public class PrakivaDocumentSaverPlugin extends Plugin {
    private static final int MAX_BACKUP_BYTES = 2 * 1024 * 1024;
    private final AtomicBoolean pickerBusy = new AtomicBoolean(false);

    private DocumentExportStore exports() {
        return new DocumentExportStore(new File(getContext().getFilesDir(), "document-exports"));
    }

    @PluginMethod
    public void saveDocument(PluginCall call) {
        String filename = call.getString("filename");
        String base64 = call.getString("base64");
        if (filename == null || filename.trim().isEmpty() || filename.length() > 180 || base64 == null || base64.length() > ((DocumentExportStore.MAX_DOCUMENT_BYTES + 2L) / 3) * 4) {
            call.reject("Invalid filename or document content (maximum 16 MiB)");
            return;
        }
        if (!pickerBusy.compareAndSet(false, true)) { call.reject("A document picker is already open"); return; }
        final String mimeType = call.getString("mimeType", "application/octet-stream");
        execute(() -> {
            String token = null;
            try {
                DocumentExportStore store = exports();
                store.purgeExpired(System.currentTimeMillis());
                token = store.stage(Base64.decode(base64, Base64.DEFAULT));
                // Capacitor saves call options TWICE during onSaveInstanceState. Strip
                // the payload before launching any external activity, not just from
                // the plugin's saveInstanceState override (Bridge also saves it).
                JSObject options = call.getData();
                while (options.keys().hasNext()) options.remove(options.keys().next());
                options.put("filename", filename);
                options.put("mimeType", mimeType);
                options.put("exportToken", token);
                final String staged = token;
                getActivity().runOnUiThread(() -> {
                    try {
                        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType(mimeType);
                        intent.putExtra(Intent.EXTRA_TITLE, filename);
                        startActivityForResult(call, intent, "documentChosen");
                    } catch (Exception error) {
                        exports().remove(staged); pickerBusy.set(false);
                        call.reject("Unable to open Save As", error);
                    }
                });
            } catch (Exception error) {
                if (token != null) exports().remove(token);
                call.getData().remove("base64"); pickerBusy.set(false);
                call.reject("Unable to prepare document for saving", error);
            }
        });
    }

    @ActivityCallback
    private void documentChosen(PluginCall call, ActivityResult result) {
        if (call == null) { pickerBusy.set(false); return; }
        final String token = call.getString("exportToken");
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            exports().remove(token); pickerBusy.set(false);
            JSObject response = new JSObject();
            response.put("saved", false);
            call.resolve(response);
            return;
        }
        final Uri uri = result.getData().getData();
        execute(() -> {
            try {
                try (OutputStream output = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                    if (output == null) throw new IllegalStateException("Document provider refused to open output stream");
                    exports().copy(token, output);
                    output.flush();
                }
                JSObject response = new JSObject();
                response.put("saved", true);
                response.put("uri", uri.toString());
                call.resolve(response);
            } catch (Exception error) {
                // ACTION_CREATE_DOCUMENT created this destination. Best effort removal
                // avoids leaving an empty/partial report after provider/write failure.
                try { DocumentsContract.deleteDocument(getContext().getContentResolver(), uri); } catch (Exception ignored) {}
                call.reject("Unable to save document: " + error.getMessage(), error);
            } finally { exports().remove(token); pickerBusy.set(false); }
        });
    }

    @PluginMethod
    public void openDocument(PluginCall call) {
        if (!pickerBusy.compareAndSet(false, true)) { call.reject("A document picker is already open"); return; }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        // Many Android providers classify custom .prakiva files as octet-stream.
        // Use */* so such files remain selectable regardless of provider MIME mapping.
        intent.setType("*/*");
        try { startActivityForResult(call, intent, "documentOpened"); }
        catch (Exception error) { pickerBusy.set(false); call.reject("Unable to open document picker", error); }
    }

    @ActivityCallback
    private void documentOpened(PluginCall call, ActivityResult result) {
        if (call == null) { pickerBusy.set(false); return; }
        pickerBusy.set(false);
        JSObject response = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            response.put("selected", false);
            call.resolve(response);
            return;
        }
        Uri uri = result.getData().getData();
        try (InputStream input = getContext().getContentResolver().openInputStream(uri);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IllegalStateException("Document provider refused to open input stream");
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count > MAX_BACKUP_BYTES) throw new IllegalArgumentException("Backup exceeds 2 MB limit");
                output.write(buffer, 0, count);
            }
            response.put("selected", true);
            response.put("base64", Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP));
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Unable to open backup document: " + error.getMessage(), error);
        }
    }
}

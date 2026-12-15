package com.personalfinance.manager;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Saves a file the app has already written to its cache folder to a place the person picks with
 * Android's own "Save as" screen (Storage Access Framework, ACTION_CREATE_DOCUMENT): Downloads,
 * internal storage folders, Google Drive or any other document provider. No storage permission is
 * needed, and the app never sees anything but the one file the person creates. If a file with
 * the same name already exists there, the system picker gives the new one a different name or
 * asks first; nothing is overwritten silently.
 */
@CapacitorPlugin(name = "DocumentSave")
public class DocumentSavePlugin extends Plugin {

    @PluginMethod
    public void saveAs(PluginCall call) {
        String source = call.getString("source");
        String fileName = call.getString("fileName");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (source == null || fileName == null) {
            call.reject("source and fileName are required");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        startActivityForResult(call, intent, "onDocumentCreated");
    }

    @ActivityCallback
    private void onDocumentCreated(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        Intent data = result.getData();
        Uri target = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || target == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("saved", false);
            call.resolve(cancelled);
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        String sourcePath = Uri.parse(call.getString("source")).getPath();
        try {
            if (sourcePath == null) {
                throw new IOException("No source file");
            }
            copy(new File(sourcePath), resolver, target);
        } catch (Exception e) {
            // Leave no empty or partial file behind in the chosen place.
            try {
                DocumentsContract.deleteDocument(resolver, target);
            } catch (Exception ignored) {
                // The provider may not support deleting; the error below still reports the failure.
            }
            call.reject("The file could not be written to the chosen place.", e);
            return;
        }

        JSObject saved = new JSObject();
        saved.put("saved", true);
        saved.put("name", displayName(resolver, target, call.getString("fileName")));
        saved.put("authority", target.getAuthority());
        saved.put("documentId", documentId(target));
        call.resolve(saved);
    }

    private static void copy(File source, ContentResolver resolver, Uri target) throws IOException {
        try (InputStream in = new FileInputStream(source); OutputStream out = resolver.openOutputStream(target, "w")) {
            if (out == null) {
                throw new IOException("The chosen place cannot be written to");
            }
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            out.flush();
        }
    }

    private static String displayName(ContentResolver resolver, Uri target, String fallback) {
        try (Cursor cursor = resolver.query(target, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null) {
                    return name;
                }
            }
        } catch (Exception ignored) {
            // Fall back to the requested name.
        }
        return fallback;
    }

    private static String documentId(Uri target) {
        try {
            return DocumentsContract.getDocumentId(target);
        } catch (Exception e) {
            return "";
        }
    }
}

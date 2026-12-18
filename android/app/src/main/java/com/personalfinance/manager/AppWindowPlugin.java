package com.personalfinance.manager;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.view.Window;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Paints the app window behind the web view in the app's page colour. On Android System WebView
 * versions before 140, Capacitor keeps the page out from under the status and navigation bars by
 * padding the window; those strips show the window's background, which would otherwise be the
 * Android theme's colour and look like a band between the status bar and the app's header.
 */
@CapacitorPlugin(name = "AppWindow")
public class AppWindowPlugin extends Plugin {

    @PluginMethod
    public void setBackgroundColor(PluginCall call) {
        String value = call.getString("color");
        if (value == null) {
            call.reject("color is required");
            return;
        }
        int color;
        try {
            color = Color.parseColor(value);
        } catch (IllegalArgumentException e) {
            call.reject("Not a colour: " + value);
            return;
        }
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            window.setBackgroundDrawable(new ColorDrawable(color));
            window.getDecorView().setBackgroundColor(color);
            call.resolve();
        });
    }
}

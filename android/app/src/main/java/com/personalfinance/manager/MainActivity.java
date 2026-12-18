package com.personalfinance.manager;

import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugin for saving a backup with Android's "Save as" screen.
        registerPlugin(DocumentSavePlugin.class);
        // The app's own plugin that paints the window in the page colour (no band under the status bar).
        registerPlugin(AppWindowPlugin.class);

        // Every screen shows financial data, so the whole window is secure: screenshots and
        // screen recordings are blocked and the recent-apps preview is blank
        // (MASTER_REQUIREMENTS §18). Set before the content is created.
        //
        // Testing phase: debug (debuggable) builds leave screenshots and screen recording on, so
        // screen problems can be captured and reported. A release build is never debuggable, so
        // it always gets FLAG_SECURE; there is no switch to forget before release. The in-app
        // privacy cover, PIN, auto-lock and database encryption are the same in both builds.
        boolean debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (!debuggable) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        }
        super.onCreate(savedInstanceState);
    }
}

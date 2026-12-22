package com.personalfinance.manager;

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
        // (MASTER_REQUIREMENTS §18). Set before the content is created, in every build: the
        // testing-phase exception for debug builds was removed on the owner's request
        // (December 2026).
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        super.onCreate(savedInstanceState);
    }
}

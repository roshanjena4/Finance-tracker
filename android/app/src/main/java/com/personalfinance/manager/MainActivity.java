package com.personalfinance.manager;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Every screen shows financial data, so the whole window is secure: screenshots and
        // screen recordings are blocked and the recent-apps preview is blank
        // (MASTER_REQUIREMENTS §18). Set before the content is created.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        super.onCreate(savedInstanceState);
    }
}

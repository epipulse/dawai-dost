package com.dawaidost.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VoiceSetupPlugin.class); // reading-aloud voice download helper (js/platform.js)
        super.onCreate(savedInstanceState);
    }
}

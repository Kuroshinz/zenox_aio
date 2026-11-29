import type { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';

const config: CapacitorConfig = {
  appId: 'io.zenox.app',
  appName: 'ZENOX',
  webDir: 'dist',
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#070103',
    preferredContentMode: 'mobile',
  },
  plugins: {
    Keyboard: {
      resize: KeyboardResize.Body,
      autoBackdropColor: 'dom',
    },
    StatusBar: {
      overlaysWebView: true,
    },
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;

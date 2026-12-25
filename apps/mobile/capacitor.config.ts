import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "lk.edupulse.app",
  appName: "EduPulse",
  webDir: "out",
  server: {
    androidScheme: "https",
    iosScheme: "capacitor",
    hostname: "localhost",
    cleartext: false,
  },
};

export default config;

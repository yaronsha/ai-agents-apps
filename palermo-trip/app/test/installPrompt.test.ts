import { describe, expect, it } from "vitest";
import { INSTALL_SNOOZE_MS, installMode, isAndroid } from "../src/installPrompt";

const now = Date.parse("2027-01-27T08:00:00Z");
const tab = { android: true, standalone: false, installed: false, installedBefore: false, offered: false, waited: false, dismissedAt: null, now };

describe("install button", () => {
  it("opens Chrome's dialog once Chrome offers the install", () => {
    expect(installMode({ ...tab, offered: true })).toBe("prompt");
  });

  it("explains the menu when no offer comes, and not before Chrome had its chance", () => {
    expect(installMode(tab)).toBeNull();
    expect(installMode({ ...tab, waited: true })).toBe("manual");
  });

  it("is hidden when the app is already installed", () => {
    expect(installMode({ ...tab, standalone: true, waited: true })).toBeNull();
    expect(installMode({ ...tab, installed: true, offered: true, waited: true })).toBeNull();
    expect(installMode({ ...tab, installedBefore: true, waited: true })).toBeNull();
  });

  it("comes back when the app was removed: Chrome offers it again", () => {
    expect(installMode({ ...tab, installedBefore: true, offered: true })).toBe("prompt");
  });

  it("stays away for a day after 'not now'", () => {
    expect(installMode({ ...tab, offered: true, dismissedAt: now - 1000 })).toBeNull();
    expect(installMode({ ...tab, offered: true, dismissedAt: now - INSTALL_SNOOZE_MS })).toBe("prompt");
  });

  it("is for Android only", () => {
    expect(installMode({ ...tab, android: false, offered: true, waited: true })).toBeNull();
    expect(isAndroid("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile")).toBe(true);
    expect(isAndroid("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130")).toBe(false);
    expect(isAndroid("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe(false);
  });
});

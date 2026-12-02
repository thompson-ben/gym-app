import { describe, expect, it } from "vitest";
import { isNativeAppUserAgent } from "@/lib/native";

describe("native app detection", () => {
  it("recognises the iOS app's user agent and nothing else", () => {
    const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    expect(isNativeAppUserAgent(`${safari.replace(" Safari/604.1", "")} NotchLiftApp/1`)).toBe(true);
    expect(isNativeAppUserAgent(safari)).toBe(false);
    expect(isNativeAppUserAgent("NotchLiftApp")).toBe(false);
    expect(isNativeAppUserAgent(null)).toBe(false);
  });
});

describe("isIosBrowserUserAgent", () => {
  it("is true for iPhone Safari and Instagram's in-app browser, false for the app, Android and desktop", async () => {
    const { isIosBrowserUserAgent } = await import("@/lib/native");
    const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";
    expect(isIosBrowserUserAgent(safari)).toBe(true);
    expect(isIosBrowserUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 410.0.0")).toBe(true);
    expect(isIosBrowserUserAgent(`${safari} NotchLiftApp/1`)).toBe(false);
    expect(isIosBrowserUserAgent("Mozilla/5.0 (Linux; Android 14) Chrome/148 Mobile Safari/537.36")).toBe(false);
    expect(isIosBrowserUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15")).toBe(false);
    expect(isIosBrowserUserAgent(null)).toBe(false);
  });
});

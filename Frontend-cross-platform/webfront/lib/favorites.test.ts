import { describe, expect, it } from "vitest";
import { getFavoriteStorageKey } from "./favorites";

describe("favorite storage scopes", () => {
  it("uses a separate key for each account and a guest-only key", () => {
    const baseKey = "lunetty:favorites:opticians";

    expect(getFavoriteStorageKey(baseKey, "user-a")).not.toBe(
      getFavoriteStorageKey(baseKey, "user-b"),
    );
    expect(getFavoriteStorageKey(baseKey, null)).toBe(`${baseKey}:guest`);
    expect(getFavoriteStorageKey(baseKey, "user-a")).not.toBe(
      getFavoriteStorageKey(baseKey, null),
    );
  });
});

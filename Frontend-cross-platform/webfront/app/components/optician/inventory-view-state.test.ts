import { describe, expect, it } from "vitest";
import {
  formatInventoryPower,
  optimisticReceiveQuantity,
  readInventoryViewState,
  writeInventoryViewState,
} from "./inventory-view-state";

describe("inventory view state", () => {
  it("round-trips shareable filters and preserves unrelated URL parameters", () => {
    const state = readInventoryViewState(
      "?orderId=order-1&stock_q=clubmaster&stock_color=noir&stock_tab=low",
    );
    const query = writeInventoryViewState("?orderId=order-1", state);

    expect(query).toContain("orderId=order-1");
    expect(
      readInventoryViewState(query),
    ).toMatchObject({
      q: "clubmaster",
      color: "noir",
      tab: "low",
    });
  });

  it("formats positive and negative lens powers with French decimal punctuation", () => {
    expect(formatInventoryPower(0.5)).toBe("+0,50");
    expect(formatInventoryPower(-0.5)).toBe("−0,50");
  });

  it("adds a received quantity optimistically without mutating its input", () => {
    expect(optimisticReceiveQuantity(3, 5)).toBe(8);
  });
});

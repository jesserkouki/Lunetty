import { describe, expect, it } from "vitest";
import { getOrderStatusTransitions } from "./order-status-transitions";

describe("getOrderStatusTransitions", () => {
  it("requires a confirmed order to enter processing before shipment", () => {
    const confirmedTransitions = getOrderStatusTransitions("CONFIRME").map(
      ({ value }) => value,
    );

    expect(confirmedTransitions).toContain("EN_TRAITEMENT");
    expect(confirmedTransitions).not.toContain("EXPEDIE");
    expect(getOrderStatusTransitions("EN_TRAITEMENT").map(({ value }) => value))
      .toContain("EXPEDIE");
  });
});

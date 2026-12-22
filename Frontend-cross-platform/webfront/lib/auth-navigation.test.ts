import { describe, expect, it } from "vitest";
import { getSignInRedirectUrl } from "./auth-navigation";

describe("sign-in redirect URLs", () => {
  it("preserves the current route and query string", () => {
    expect(getSignInRedirectUrl("/opticiens/test?section=produits")).toBe(
      "/sign-in?redirect_url=%2Fopticiens%2Ftest%3Fsection%3Dproduits",
    );
  });
});

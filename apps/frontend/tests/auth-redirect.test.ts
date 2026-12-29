import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveSafeAuthDestination } from "../lib/auth-redirect";

const ORIGIN = "https://app.example.com";

describe("safe post-authentication destinations", () => {
  it("preserves a normal same-origin path, query, and hash", () => {
    assert.equal(
      resolveSafeAuthDestination("/dashboard?tab=posts#recent", ORIGIN),
      "https://app.example.com/dashboard?tab=posts#recent",
    );
  });

  it("keeps a same-origin double-slash path on the trusted origin", () => {
    const destination = resolveSafeAuthDestination(
      "https://app.example.com//evil.example",
      ORIGIN,
    );

    assert.equal(destination, "https://app.example.com//evil.example");
    assert.equal(new URL(destination!).origin, ORIGIN);
  });

  it("keeps a normalized triple-slash path on the trusted origin", () => {
    const destination = resolveSafeAuthDestination(
      "https://app.example.com/\\\\evil.example",
      ORIGIN,
    );

    assert.equal(destination, "https://app.example.com///evil.example");
    assert.equal(new URL(destination!).origin, ORIGIN);
  });

  it("rejects external and protocol-relative destinations", () => {
    assert.equal(
      resolveSafeAuthDestination("https://evil.example/dashboard", ORIGIN),
      null,
    );
    assert.equal(
      resolveSafeAuthDestination("//evil.example/dashboard", ORIGIN),
      null,
    );
    assert.equal(
      resolveSafeAuthDestination(
        "https://app.example.com.evil.example",
        ORIGIN,
      ),
      null,
    );
  });

  it("rejects unsafe protocols and credentials", () => {
    assert.equal(
      resolveSafeAuthDestination("javascript:alert(1)", ORIGIN),
      null,
    );
    assert.equal(
      resolveSafeAuthDestination("data:text/html,test", ORIGIN),
      null,
    );
    assert.equal(
      resolveSafeAuthDestination(
        "https://user:pass@app.example.com/dashboard",
        ORIGIN,
      ),
      null,
    );
  });

  it("rejects destinations that would loop through authentication routes", () => {
    assert.equal(resolveSafeAuthDestination("/auth/complete", ORIGIN), null);
    assert.equal(
      resolveSafeAuthDestination("/auth/complete?flow=sign-in", ORIGIN),
      null,
    );
    assert.equal(
      resolveSafeAuthDestination("/auth/complete/retry", ORIGIN),
      null,
    );
    assert.equal(resolveSafeAuthDestination("/sign-in", ORIGIN), null);
    assert.equal(resolveSafeAuthDestination("/sign-in/", ORIGIN), null);
    assert.equal(resolveSafeAuthDestination("/sign-in/verify", ORIGIN), null);
    assert.equal(resolveSafeAuthDestination("/sign-up", ORIGIN), null);
    assert.equal(resolveSafeAuthDestination("/sign-up/", ORIGIN), null);
    assert.equal(
      resolveSafeAuthDestination("/sign-up/verify-email-address", ORIGIN),
      null,
    );
  });

  it("preserves a valid same-origin application destination", () => {
    assert.equal(
      resolveSafeAuthDestination("/posts?filter=recent#library", ORIGIN),
      "https://app.example.com/posts?filter=recent#library",
    );
  });
});

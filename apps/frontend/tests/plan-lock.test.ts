// Deterministic tests for the shared per-user transaction advisory lock
// builder. These prove parameter binding and statement shape only; real lock
// serialization must be verified against PostgreSQL.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  USER_PLAN_ADVISORY_LOCK_NAMESPACE,
  userPlanAdvisoryLockQuery,
} from "../lib/plan-lock-core";

describe("user plan advisory lock", () => {
  it("binds the namespace and exact user ID as separate hashtext keys", () => {
    const userId = "user_123' OR '1'='1";
    let capturedSql = "";
    let capturedValues: unknown[] = [];
    const sentinel = { query: "sentinel" };

    const result = userPlanAdvisoryLockQuery((strings, ...values) => {
      capturedSql = strings.join("?");
      capturedValues = values;
      return sentinel;
    }, userId);

    assert.equal(result, sentinel);
    const normalized = capturedSql.replace(/\s+/g, " ").toLowerCase();
    assert.match(normalized, /select pg_advisory_xact_lock\(/);
    assert.match(normalized, /hashtext\(\?\), hashtext\(\?\)/);
    assert.deepEqual(capturedValues, [
      USER_PLAN_ADVISORY_LOCK_NAMESPACE,
      userId,
    ]);
    assert.equal(capturedSql.includes(userId), false);
    assert.equal(
      capturedSql.includes(USER_PLAN_ADVISORY_LOCK_NAMESPACE),
      false,
    );
  });

  it("rejects a missing or blank user ID before building a query", () => {
    for (const userId of ["", "   ", 42 as unknown as string]) {
      let calls = 0;
      assert.throws(
        () =>
          userPlanAdvisoryLockQuery(() => {
            calls += 1;
            return "unreachable";
          }, userId),
        /non-empty user ID/,
      );
      assert.equal(calls, 0);
    }
  });
});

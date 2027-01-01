// Deterministic tests for the user-plan persistence primitives. A fake query
// executor proves validation, parameter binding and statement shape only; it
// cannot establish PostgreSQL constraint, conflict or timestamp behavior.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { PlanId } from "../lib/plans";
import {
  decidePublicPlanSwitch,
  isStoredPlanId,
  parseStoredUserPlanRow,
  readUserPlanWithDb,
  setUserPlanQuery,
  setUserPlanWithDb,
  type UserPlanQuery,
} from "../lib/user-plan-store-core";

type QueryCapture = {
  sql: string;
  values: unknown[];
  calls: number;
};

function createFakeQuery(rows: unknown, capture?: QueryCapture): UserPlanQuery {
  return async (strings, ...values) => {
    if (capture) {
      capture.sql = strings.join("?");
      capture.values = values;
      capture.calls += 1;
    }
    return rows;
  };
}

function normalizedSql(sql: string): string {
  return sql.replace(/\s+/g, " ").trim().toLowerCase();
}

describe("server-side user-plan write boundary", () => {
  it("has no exported plan writer that bypasses the advisory lock", () => {
    const source = readFileSync(
      path.join(process.cwd(), "lib", "user-plan-store.ts"),
      "utf8",
    );
    const exportedFunctions = [
      ...source.matchAll(/export\s+(?:async\s+)?function\s+(\w+)/g),
    ].map((match) => match[1]);

    assert.deepEqual(exportedFunctions.sort(), [
      "getStoredUserPlan",
      "switchStoredUserPlan",
    ]);
    assert.doesNotMatch(source, /\bsetStoredUserPlan\b/);
    assert.doesNotMatch(source, /\bsetUserPlanWithDb\b/);

    const switchStart = source.indexOf(
      "export async function switchStoredUserPlan",
    );
    assert.notEqual(switchStart, -1);
    const switchSource = source.slice(switchStart);
    const lockCall = switchSource.indexOf(
      "userPlanAdvisoryLockQuery(txn, userId)",
    );
    const upsertCall = switchSource.indexOf(
      "setUserPlanQuery(txn, userId, trustedPlanId)",
    );
    assert.match(switchSource, /await sql\.transaction\(/);
    assert.notEqual(lockCall, -1);
    assert.notEqual(upsertCall, -1);
    assert.ok(lockCall < upsertCall);
    assert.doesNotMatch(
      switchSource,
      /usage_periods|usage_reservations|chat_allowance_reservations/,
    );
  });
});

describe("public self-service plan switching", () => {
  it("allows switching from Free to Pro", () => {
    assert.deepEqual(decidePublicPlanSwitch("pro"), {
      allowed: true,
      planId: "pro",
    });
  });

  it("allows switching from Pro to Free", () => {
    assert.deepEqual(decidePublicPlanSwitch("free"), {
      allowed: true,
      planId: "free",
    });
  });

  it("rejects unsupported client plan values", () => {
    for (const value of ["PRO", "enterprise", "", null, 42]) {
      assert.deepEqual(decidePublicPlanSwitch(value), {
        allowed: false,
        reason: "invalid_plan",
      });
    }
  });

  it("requires server authentication and routes through the policy decision", () => {
    const source = readFileSync(
      path.join(process.cwd(), "actions", "plan-actions.ts"),
      "utf8",
    );

    assert.match(source, /const user = await currentUser\(\)/);
    assert.match(source, /if \(!user\)/);
    assert.match(source, /reason: "unauthenticated"/);
    assert.match(source, /const decision = decidePublicPlanSwitch\(planId\)/);
    assert.match(source, /if \(!decision\.allowed\)/);
    assert.match(source, /switchStoredUserPlan\(user\.id, decision\.planId\)/);
    assert.doesNotMatch(source, /switchStoredUserPlan\(user\.id, planId\)/);
  });

  it("maps storage failures to a generic plan update failure", () => {
    const source = readFileSync(
      path.join(process.cwd(), "actions", "plan-actions.ts"),
      "utf8",
    );

    assert.match(source, /try \{/);
    assert.match(source, /catch \{/);
    assert.match(source, /reason: "plan_update_failed"/);
  });
});

describe("stored user-plan validation", () => {
  it("accepts only the canonical plan IDs", () => {
    assert.equal(isStoredPlanId("free"), true);
    assert.equal(isStoredPlanId("pro"), true);
    assert.equal(isStoredPlanId("PRO"), false);
    assert.equal(isStoredPlanId("enterprise"), false);
    assert.equal(isStoredPlanId(null), false);
  });
});

describe("reading a stored user plan", () => {
  it("reads a stored Free plan by a bound user ID", async () => {
    const userId = "user_123' OR '1'='1";
    const capture: QueryCapture = { sql: "", values: [], calls: 0 };

    const result = await readUserPlanWithDb(
      createFakeQuery([{ plan_id: "free" }], capture),
      userId,
    );

    assert.deepEqual(result, { planId: "free" });
    assert.equal(capture.calls, 1);
    assert.deepEqual(capture.values, [userId]);
    const sql = normalizedSql(capture.sql);
    assert.match(sql, /from public\.user_plans/);
    assert.match(sql, /where user_id = \?/);
    assert.match(sql, /limit 1/);
    assert.equal(sql.includes(userId), false);
  });

  it("reads a stored Pro plan", async () => {
    const result = await readUserPlanWithDb(
      createFakeQuery([{ plan_id: "pro" }]),
      "user_123",
    );

    assert.deepEqual(result, { planId: "pro" });
  });

  it("returns null when no plan row exists", async () => {
    const result = await readUserPlanWithDb(createFakeQuery([]), "user_123");

    assert.equal(result, null);
  });

  it("rejects unexpected stored plan values", async () => {
    await assert.rejects(
      readUserPlanWithDb(
        createFakeQuery([{ plan_id: "enterprise" }]),
        "user_123",
      ),
      /Unsupported user plan ID/,
    );
  });

  it("rejects an invalid user ID before executing a query", async () => {
    for (const userId of ["", "   ", 42 as unknown as string]) {
      const capture: QueryCapture = { sql: "", values: [], calls: 0 };
      await assert.rejects(
        readUserPlanWithDb(createFakeQuery([], capture), userId),
        /non-empty user ID/,
      );
      assert.equal(capture.calls, 0);
    }
  });

  it("propagates the original database error without returning a plan", async () => {
    const databaseError = new Error("database connection failed");
    const failingQuery: UserPlanQuery = async () => {
      throw databaseError;
    };

    await assert.rejects(
      readUserPlanWithDb(failingQuery, "user_123"),
      (error) => error === databaseError,
    );
  });
});

describe("parsing a stored user-plan row", () => {
  it("maps absent rows to null and validates present plan IDs", () => {
    assert.equal(parseStoredUserPlanRow(undefined), null);
    assert.deepEqual(parseStoredUserPlanRow({ plan_id: "pro" }), {
      planId: "pro",
    });
    assert.throws(
      () => parseStoredUserPlanRow({ plan_id: "enterprise" }),
      /Unsupported user plan ID/,
    );
  });
});

describe("building a user-plan statement", () => {
  it("validates synchronously before returning the transaction query", () => {
    let capturedSql = "";
    let capturedValues: unknown[] = [];
    const sentinel = { query: "sentinel" };

    const result = setUserPlanQuery(
      (strings, ...values) => {
        capturedSql = strings.join("?");
        capturedValues = values;
        return sentinel;
      },
      "user_456",
      "pro",
    );

    assert.equal(result, sentinel);
    assert.deepEqual(capturedValues, ["user_456", "pro"]);
    assert.match(capturedSql.toLowerCase(), /insert into public\.user_plans/);
    assert.equal(capturedSql.includes("user_456"), false);

    let calls = 0;
    assert.throws(
      () =>
        setUserPlanQuery(
          () => {
            calls += 1;
            return "unreachable";
          },
          "user_456",
          "enterprise" as unknown as PlanId,
        ),
      /Unsupported user plan ID/,
    );
    assert.equal(calls, 0);
  });
});

describe("storing a user plan", () => {
  it("upserts without string interpolation and returns the stored plan", async () => {
    for (const planId of ["free", "pro"] as const) {
      const capture: QueryCapture = { sql: "", values: [], calls: 0 };

      const result = await setUserPlanWithDb(
        createFakeQuery([{ plan_id: planId }], capture),
        "user_456",
        planId,
      );

      assert.deepEqual(result, { planId });
      assert.equal(capture.calls, 1);
      assert.deepEqual(capture.values, ["user_456", planId]);

      const sql = normalizedSql(capture.sql);
      assert.equal(sql.includes("user_456"), false);
      assert.equal(sql.includes(`'${planId}'`), false);
      assert.match(sql, /insert into public\.user_plans/);
    }
  });

  it("preserves created_at on conflict and updates plan_id and updated_at", async () => {
    const capture: QueryCapture = { sql: "", values: [], calls: 0 };

    await setUserPlanWithDb(
      createFakeQuery([{ plan_id: "pro" }], capture),
      "user_789",
      "pro",
    );

    const sql = normalizedSql(capture.sql);
    const conflictStart = sql.indexOf("on conflict");
    assert.notEqual(conflictStart, -1);
    const conflictClause = sql.slice(conflictStart);

    assert.match(conflictClause, /on conflict \(user_id\) do update/);
    assert.match(conflictClause, /plan_id = excluded\.plan_id/);
    assert.match(conflictClause, /updated_at = \(now\(\) at time zone 'utc'\)/);
    assert.doesNotMatch(conflictClause, /created_at/);
    assert.match(conflictClause, /returning plan_id/);
  });

  it("rejects an invalid plan before executing a query", async () => {
    const capture: QueryCapture = { sql: "", values: [], calls: 0 };

    await assert.rejects(
      setUserPlanWithDb(
        createFakeQuery([], capture),
        "user_123",
        "enterprise" as unknown as PlanId,
      ),
      /Unsupported user plan ID/,
    );
    assert.equal(capture.calls, 0);
  });

  it("rejects an invalid user ID before executing a query", async () => {
    for (const userId of ["", "   ", 42 as unknown as string]) {
      const capture: QueryCapture = { sql: "", values: [], calls: 0 };
      await assert.rejects(
        setUserPlanWithDb(createFakeQuery([], capture), userId, "pro"),
        /non-empty user ID/,
      );
      assert.equal(capture.calls, 0);
    }
  });

  it("rejects an unexpected plan returned by the upsert", async () => {
    await assert.rejects(
      setUserPlanWithDb(
        createFakeQuery([{ plan_id: "enterprise" }]),
        "user_123",
        "pro",
      ),
      /Unsupported user plan ID/,
    );
  });

  it("fails when the upsert returns no row", async () => {
    await assert.rejects(
      setUserPlanWithDb(createFakeQuery([]), "user_123", "pro"),
      /upsert returned no row/,
    );
  });

  it("propagates the original database error when storing a plan", async () => {
    const databaseError = new Error("database connection failed");
    const failingQuery: UserPlanQuery = async () => {
      throw databaseError;
    };

    await assert.rejects(
      setUserPlanWithDb(failingQuery, "user_123", "pro"),
      (error) => error === databaseError,
    );
  });
});

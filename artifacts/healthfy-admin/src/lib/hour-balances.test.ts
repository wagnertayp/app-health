import assert from "node:assert/strict";
import test from "node:test";
import { buildCustomerHourSummaries } from "./hour-balances";

test("manual hour additions increase the customer's balance without counting as usage", () => {
  const summaries = buildCustomerHourSummaries(
    [
      { customerId: "client-a", status: "paid", hoursTotal: 10 },
      { customerId: "client-a", status: "pending", hoursTotal: 20 },
    ],
    [
      { customerId: "client-a", status: "adicionado", value: 4 },
      { customerId: "client-a", status: "registrado", value: 3 },
    ],
  );

  assert.deepEqual(summaries["client-a"], {
    sold: 14,
    added: 4,
    used: 3,
    balance: 11,
  });
});

test("hours without a customer do not appear in customer summaries", () => {
  const summaries = buildCustomerHourSummaries([], [
    { status: "adicionado", value: 5 },
  ]);

  assert.deepEqual(summaries, {});
});

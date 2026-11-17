type HourInvoice = {
  customerId: string;
  status: string;
  hoursTotal?: number | null;
};

type HourEntry = {
  customerId?: string | null;
  status: string;
  value: number;
};

export const HOUR_CREDIT_STATUS = "adicionado";

export type CustomerHourSummary = {
  sold: number;
  added: number;
  used: number;
  balance: number;
};

export function isHourCredit(entry: Pick<HourEntry, "status">) {
  return entry.status === HOUR_CREDIT_STATUS;
}

export function buildCustomerHourSummaries(
  invoices: readonly HourInvoice[],
  entries: readonly HourEntry[],
) {
  const summaries: Record<string, CustomerHourSummary> = {};
  const get = (customerId: string) => {
    summaries[customerId] ??= { sold: 0, added: 0, used: 0, balance: 0 };
    return summaries[customerId];
  };

  for (const invoice of invoices) {
    if (invoice.status === "paid" && (invoice.hoursTotal ?? 0) > 0) {
      get(invoice.customerId).sold += invoice.hoursTotal ?? 0;
    }
  }

  for (const entry of entries) {
    if (!entry.customerId) continue;
    const summary = get(entry.customerId);
    if (isHourCredit(entry)) {
      summary.sold += entry.value;
      summary.added += entry.value;
    } else {
      summary.used += entry.value;
    }
  }

  for (const summary of Object.values(summaries)) {
    summary.balance = summary.sold - summary.used;
  }

  return summaries;
}

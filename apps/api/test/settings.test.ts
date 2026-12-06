import { describe, expect, it } from "vitest";
import { SETTING_DEFAULTS, SETTING_SCHEMAS } from "../src/common/settings";

describe("finance settings", () => {
  it("provides safe defaults for invoice creation and receipts", () => {
    expect(SETTING_DEFAULTS["settings.finance"]).toEqual({
      invoiceDueDays: 14,
      monthlyDueDay: 10,
      invoiceFormat: "INV-{YYYY}-{SEQ6}",
      receiptFormat: "RCT-{YYYY}-{SEQ6}",
    });
  });

  it("accepts supported document formats and rejects unsafe patterns", () => {
    const schema = SETTING_SCHEMAS["settings.finance"];
    expect(
      schema.safeParse({
        invoiceDueDays: 30,
        monthlyDueDay: 15,
        invoiceFormat: "BILL-{YYYY}-{SEQ8}",
        receiptFormat: "PAY-{YYYY}-{SEQ6}",
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        invoiceDueDays: 0,
        monthlyDueDay: 31,
        invoiceFormat: "INV-{SEQ6}",
        receiptFormat: "RCT-{YYYY}-{SEQ6}",
      }).success,
    ).toBe(false);
  });
});

import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../src/clients/subscriptions.js", () => ({
  fetchEndingOfferings: vi.fn().mockResolvedValue([
    {
      code: "7855",
      name: "和運租車",
      issueMarketLabel: "初上市",
      subscriptionEndDate: "2026-08-03",
      actualUnderwritingPrice: 42,
      actualUnderwritingShares: 14_412_000,
      totalUnderwritingAmount: 605_304_000,
      allotmentDate: "2026-08-11",
      cancelled: false,
    },
  ]),
}));

vi.mock("../src/clients/quotes.js", () => ({
  fetchQuote: vi.fn().mockRejectedValue(new Error("測試行情缺失")),
}));

vi.mock("../src/clients/capital.js", () => ({
  fetchCapitalInfo: vi.fn().mockResolvedValue({
    code: "7855",
    issuedCommonShares: 192_527_928,
  }),
}));

vi.mock("../src/clients/mops-issuance.js", () => ({
  fetchMopsIssuance: vi.fn(),
}));

vi.mock("../src/config.js", () => ({
  isExternalFetchEnabled: vi.fn().mockReturnValue(true),
  isFugleFetchEnabled: vi.fn().mockReturnValue(false),
  isMopsFetchEnabled: vi.fn().mockReturnValue(false),
  loadIssuanceOverrides: vi.fn().mockResolvedValue({}),
  loadPolicy: vi.fn().mockReturnValue({
    minDiscountPercent: 20,
    minSafetyMarginPercent: 10,
  }),
}));

vi.mock("../src/clients/line.js", () => ({
  pushLineMessageToRecipients: vi.fn(),
}));

vi.mock("../src/run-history.js", () => ({
  loadSentRecipientHashes: vi.fn().mockResolvedValue(new Set<string>()),
  recordSuccessfulDeliveries: vi.fn(),
}));

import { run } from "../src/app.js";
import { pushLineMessageToRecipients } from "../src/clients/line.js";
import { fetchEndingOfferings } from "../src/clients/subscriptions.js";
import { recordSuccessfulDeliveries } from "../src/run-history.js";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  delete process.env.LINE_TARGET_ID_001;
});

it("行情失敗時仍保留已成功取得的原已發行股數", async () => {
  const message = await run("2026-08-03", true);

  expect(message).toContain("7855 和運租車");
  expect(message).toContain("原已發行股數：192,527,928 股");
  expect(message).toContain("整次新增發行股數：資料不足");
  expect(message).toContain("原因：測試行情缺失");
});

it("本機正式執行在當日零筆申購時不發送 LINE 或寫入紀錄", async () => {
  process.env.LINE_TARGET_ID_001 = "U-test-user";
  vi.mocked(fetchEndingOfferings).mockResolvedValueOnce([]);

  const message = await run("2099-01-01", false);

  expect(message).toContain("今日截止：0 檔");
  expect(pushLineMessageToRecipients).not.toHaveBeenCalled();
  expect(recordSuccessfulDeliveries).not.toHaveBeenCalled();
});

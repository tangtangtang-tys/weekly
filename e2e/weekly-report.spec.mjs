import { expect, test } from "@playwright/test";

const preferences = {
  onboardingCompleted: true,
  onboardingStep: 3,
  weekStartDay: 1,
  defaultTemplate: "standard",
  expressionStyle: "professional",
  aiSetupSkipped: true,
  anonymousTelemetryEnabled: false,
};

const entries = [
  {
    category: "completed",
    content: "完成设备测试账号反激活方案评审，明确MVP范围及三端链路。",
  },
  { category: "in_progress", content: "推进周报生成闭环交互联调。" },
  { category: "risk", content: "发现原生自动化无法访问 WKWebView 控件树。" },
  { category: "next_plan", content: "下周补充周报历史快照查看能力。" },
];

async function addEntry(page, entry) {
  await page.getByLabel("工作内容", { exact: true }).fill(entry.content);
  await page.getByLabel("工作分类").selectOption(entry.category);
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByText(entry.content, { exact: true })).toBeVisible();
}

async function chooseMenuItem(menu, itemName) {
  const details = menu.locator("xpath=ancestor::details");
  if (!(await details.evaluate((element) => element.open))) await menu.click();
  await details.getByRole("button", { name: itemName, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((value) => {
    localStorage.clear();
    localStorage.setItem("weekly-preferences-v1", JSON.stringify(value));
  }, preferences);
});

test("completes the report generation, update, export, and adaptive layout loop", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("浏览器内存模式")).toBeVisible();
  await expect(page.getByText("这一周还没有记录")).toBeVisible();

  for (const entry of entries) await addEntry(page, entry);
  await expect(page.getByText("4 条记录", { exact: true })).toBeVisible();
  await expect(page.getByText("4 条纳入周报", { exact: true })).toBeVisible();

  const includedEntryChecks = page.locator(
    '.entry-item input[aria-label="排除周报"]',
  );
  while ((await includedEntryChecks.count()) > 0) {
    await includedEntryChecks.first().uncheck();
  }
  const generateButton = page.getByRole("button", { name: "生成本周周报" });
  await expect(generateButton).toBeDisabled();
  await expect(
    page.getByText("请先勾选需要纳入周报的工作记录。"),
  ).toBeVisible();

  const excludedEntryChecks = page.locator(
    '.entry-item input[aria-label="纳入周报"]',
  );
  while ((await excludedEntryChecks.count()) > 0) {
    await excludedEntryChecks.first().check();
  }
  await expect(generateButton).toBeEnabled();
  await generateButton.click();

  const reportPane = page.locator("#weekly-report-pane");
  const reportTitle = page.getByLabel("周报标题");
  await expect(reportTitle).toBeVisible();
  for (const entry of entries) {
    await expect
      .poll(async () => {
        const values = await page
          .locator(".report-section-editor textarea")
          .evaluateAll((editors) => editors.map((editor) => editor.value));
        return values.filter((value) => value.includes(entry.content)).length;
      })
      .toBe(1);
  }
  await expect(page.getByText("已引用")).toHaveCount(4);

  const completedEditor = page.getByLabel("本周完成内容");
  await completedEditor.fill("用户编辑的完成摘要。");
  await expect(page.getByText("保存中…")).toBeVisible();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible({
    timeout: 5_000,
  });

  const incrementalText = "补充一条可增量纳入的完成记录。";
  await addEntry(page, { category: "completed", content: incrementalText });
  await expect(
    page.getByText("工作记录已更新，可增量补充周报。"),
  ).toBeVisible();
  await page
    .locator(".source-change-note")
    .getByRole("button", { name: "增量补充" })
    .click();
  await expect(completedEditor).toHaveValue(new RegExp(incrementalText));
  expect(
    (await completedEditor.inputValue()).split(incrementalText),
  ).toHaveLength(2);

  await chooseMenuItem(
    reportPane.getByText("更新周报", { exact: true }),
    "增量补充",
  );
  await expect(page.getByText("没有需要补充的新记录")).toBeVisible();
  expect(
    (await completedEditor.inputValue()).split(incrementalText),
  ).toHaveLength(2);

  await chooseMenuItem(
    reportPane.getByText("更新周报", { exact: true }),
    "重新生成",
  );
  const confirmDialog = page.getByRole("alertdialog", {
    name: "重新生成当前周报？",
  });
  await expect(confirmDialog).toBeVisible();
  await confirmDialog.getByRole("button", { name: "取消" }).click();
  await expect(completedEditor).toHaveValue(/^用户编辑的完成摘要/);

  await chooseMenuItem(
    reportPane.getByText("更新周报", { exact: true }),
    "重新生成",
  );
  await confirmDialog.getByRole("button", { name: "确认重新生成" }).click();
  await expect(completedEditor).toHaveValue(new RegExp(incrementalText));
  await expect(completedEditor).not.toHaveValue(/用户编辑的完成摘要。/);

  for (const [menuItem, expected] of [
    ["复制纯文本", "本周完成"],
    ["复制 Markdown", "## 一、本周完成"],
    ["复制富文本", "本周完成"],
  ]) {
    await chooseMenuItem(
      reportPane.getByText("复制", { exact: true }),
      menuItem,
    );
    await expect(page.getByText("周报已复制到剪贴板")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain(expected);
  }

  for (const [menuItem, extension] of [
    ["导出 Markdown", ".md"],
    ["导出 TXT", ".txt"],
  ]) {
    const downloadPromise = page.waitForEvent("download");
    await chooseMenuItem(reportPane.getByLabel("导出周报"), menuItem);
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      new RegExp(`^周简_\\d{4}年第\\d{2}周_\\d{8}-\\d{8}\\${extension}$`),
    );
  }

  await page.screenshot({
    path: "/private/tmp/weekly-v020-browser-1440x900.png",
    fullPage: false,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1440);

  await page.setViewportSize({ width: 1024, height: 680 });
  const recordsTab = page.getByRole("tab", { name: "工作记录" });
  const reportTab = page.getByRole("tab", { name: "周报" });
  await expect(recordsTab).toBeVisible();
  await recordsTab.click();
  await expect(recordsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".records-pane")).toBeVisible();
  await expect(page.locator("#weekly-report-pane")).toBeHidden();

  await reportTab.click();
  await expect(reportTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".records-pane")).toBeHidden();
  await expect(page.locator("#weekly-report-pane")).toBeVisible();
  await expect(completedEditor).toHaveValue(new RegExp(incrementalText));
  await page.screenshot({
    path: "/private/tmp/weekly-v020-browser-1024x680.png",
    fullPage: false,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1024);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".records-pane")).toBeVisible();
  await expect(page.locator("#weekly-report-pane")).toBeVisible();
  await expect(completedEditor).toHaveValue(new RegExp(incrementalText));
});

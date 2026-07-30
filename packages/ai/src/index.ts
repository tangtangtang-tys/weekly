import type { WorkEntry } from "@weekly/domain";

export type AiOutcome = "success" | "failure" | "unknown";
export interface GenerateReportRequest {
  entries: WorkEntry[];
  signal?: AbortSignal;
}
export interface GenerateReportResult {
  outcome: AiOutcome;
  markdown?: string;
  errorCode?: string;
}
export interface AiProvider {
  generate(request: GenerateReportRequest): Promise<GenerateReportResult>;
}

export class MockAiProvider implements AiProvider {
  constructor(
    private readonly mode: "success" | "failure" | "unknown" = "success",
    private readonly latency = 0,
  ) {}
  async generate({
    entries,
    signal,
  }: GenerateReportRequest): Promise<GenerateReportResult> {
    await delay(this.latency, signal);
    if (signal?.aborted) throw new DOMException("生成已取消", "AbortError");
    if (this.mode === "failure")
      return { outcome: "failure", errorCode: "MOCK_AI_UNAVAILABLE" };
    if (this.mode === "unknown")
      return { outcome: "unknown", errorCode: "MOCK_AI_RESULT_UNKNOWN" };
    const grouped = new Map<WorkEntry["category"], WorkEntry[]>();
    for (const entry of entries) {
      const items = grouped.get(entry.category) ?? [];
      items.push(entry);
      grouped.set(entry.category, items);
    }
    const lines = [...grouped].flatMap(([category, items]) => [
      `## ${labels[category]}`,
      ...items.map((item) => `- ${item.content}`),
    ]);
    return { outcome: "success", markdown: lines.join("\n") };
  }
}

const labels: Record<WorkEntry["category"], string> = {
  completed: "本周完成",
  in_progress: "进行中事项",
  risk: "风险与问题",
  next_plan: "下周计划",
};
function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted)
      return reject(new DOMException("生成已取消", "AbortError"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("生成已取消", "AbortError"));
      },
      { once: true },
    );
  });
}

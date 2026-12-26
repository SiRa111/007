import fs from "node:fs";
import path from "node:path";

export interface ToolCallLog {
  toolName: string;
  args: Record<string, unknown>;
  durationMs: number;
  ok: boolean;
}

export interface AgentStepLog {
  stepIndex: number;
  finishReason: string;
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
  toolNames: string[];
}

export interface AgentTurnLog {
  timestamp: string;
  mode: "stream" | "generate";
  userId: string;
  sessionId: string;
  modelId: string;
  userMessage: string;
  setupBreakdownMs: {
    sessionMs: number;
    promptMs: number;
    mcpConnectMs: number;
    totalSetupMs: number;
  };
  toolCalls: ToolCallLog[];
  steps: AgentStepLog[];
  totalTurnMs: number;
  error?: string;
}

const LOG_DIR = path.join(process.cwd(), "logs");
const LOG_FILE = path.join(LOG_DIR, "agent-timing.jsonl");

export function appendAgentTurnLog(entry: AgentTurnLog) {
  try {
    if (!fs.existsSync(LOG_DIR)) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
    }
    fs.appendFileSync(LOG_FILE, JSON.stringify(entry) + "\n", "utf8");
  } catch {
    // Never fail a user request due to logging I/O (e.g., read-only serverless FS)
  }
}

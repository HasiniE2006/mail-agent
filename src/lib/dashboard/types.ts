export interface EmailClassification {
  department?: string;
  intent: string;
  confidence: number;
  risk: string;
  suspicious: boolean;
  suspiciousSignals: string[];
  ambiguous: boolean;
  ambiguityReason: string | null;
  reasoning: string;
  evidence: string[];
  extractedData: {
    invoiceNumber: string | null;
    amount: number | null;
    currency: string | null;
    dueDate: string | null;
    paymentReference: string | null;
    requestedAction: string | null;
  };
  modelProvider: string;
  modelName: string;
}

export interface EmailApproval {
  id: string;
  reason: string;
  proposedAction: string;
  proposedReply: {
    subject: string;
    body: string;
    purpose: string;
    factualClaims: string[];
  } | null;
  status: string; // "pending" | "approved" | "rejected"
}

export interface EmailAction {
  id: string;
  actionType: string;
  status: string;
  reason: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface EmailReply {
  id: string;
  subject: string;
  body: string;
  status: string;
  provider: string;
  sentAt: string;
}

export interface EmailTask {
  id: string;
  type: string;
  title: string;
  description: string;
  priority: string;
  status: string;
}

export interface Email {
  id: string;
  messageId: string;
  sender: string;
  recipient: string;
  subject: string;
  body: string;
  receivedAt: string;
  /** "unprocessed" | "processing" | "completed" | "needs_review" | "failed" */
  status: string;
  classification?: EmailClassification | null;
  actions?: EmailAction[];
  replies?: EmailReply[];
  approvals?: EmailApproval[];
  tasks?: EmailTask[];
}

export interface Stats {
  processed: number;
  autoHandled: number;
  needsApproval: number;
  highRisk: number;
  failed: number;
  history?: { date: string; automationRate: number; timeSaved: number }[];
}

export type AgentState = "IDLE" | "PROCESSING" | "WAITING_APPROVAL";

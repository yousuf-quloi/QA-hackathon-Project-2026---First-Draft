export interface RunCredentials {
  username?: string;
  password?: string;
}

export interface QAStep {
  stepNumber: number;
  description: string;
  actionType: 'navigate' | 'click' | 'type' | 'verify';
  targetHint: string;
  expectedOutcome: string;
}

export interface RunChecklistItem {
  id: string;
  description: string;
  status: 'pending' | 'passed' | 'failed';
  feedback?: string;
}

export interface RunStep {
  id: string;
  action: string;
  screenshot?: string;
  status: 'success' | 'failed' | 'blocked' | 'failure';
  timestamp: string;
}

export interface RequirementResult {
  requirement: string;
  observed: string;
  matches: boolean;
}

export interface RunReport {
  overallVerdict: 'pass' | 'fail' | 'partial';
  confidenceScore: number;
  requirementResults: RequirementResult[];
  discrepancies: string[];
}

export interface Run {
  _id: string;
  title: string;
  targetUrl: string;
  instructionsText: string;
  documentFilename?: string;
  credentials?: RunCredentials;
  hasCredentials?: boolean;
  generatedChecklist: QAStep[];
  status: 'draft' | 'checklist_ready' | 'running' | 'completed' | 'failed';
  steps: RunStep[];
  report?: RunReport | null;
  createdAt: string;
}

export interface DBConfigStatus {
  connected: boolean;
  isMock: boolean;
  uri?: string;
}

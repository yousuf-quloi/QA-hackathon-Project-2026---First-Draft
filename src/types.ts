export interface RunCredentials {
  username?: string;
  password?: string;
}

export interface RequirementSource {
  _id: string;
  sourceType: 'FRD' | 'BRD' | 'JIRA_TICKET';
  title: string;
  rawContent: string;
  jiraKey?: string;
  createdAt: string;
}

export interface TestCaseStep {
  stepNumber: number;
  description: string;
  actionType: 'navigate' | 'click' | 'type' | 'verify';
  targetHint: string;
  expectedOutcome: string;
}

export interface TestCase {
  _id: string;
  title: string;
  sourceIds: string[]; // references to RequirementSource
  steps: TestCaseStep[];
  status: 'not_run' | 'passed' | 'failed' | 'blocked';
  createdAt: string;
}

export interface RunResultStep {
  stepNumber: number;
  description: string;
  status: 'success' | 'failed' | 'blocked' | 'warning' | 'pending';
  screenshotRef?: string;
  aiNote?: string;
}

export interface RunResult {
  testCaseId: string;
  status: 'not_run' | 'passed' | 'failed' | 'blocked';
  steps: RunResultStep[];
}

export interface Run {
  _id: string;
  targetUrl: string;
  credentials?: RunCredentials;
  hasCredentials?: boolean;
  testCaseIds: string[]; // references to TestCase
  status: 'running' | 'completed' | 'failed';
  results: RunResult[];
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}

export interface DBConfigStatus {
  connected: boolean;
  isMock: boolean;
  uri?: string;
}

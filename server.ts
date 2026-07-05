import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import mongoose, { Schema } from 'mongoose';
import { Server as SocketServer } from 'socket.io';
import dotenv from 'dotenv';
import { createRequire } from 'module';
import crypto from 'crypto';
import { runAgent } from './src/lib/AgentRunner';
import { GoogleGenAI, Type } from '@google/genai';

const require = createRequire(import.meta.url);
const pdf = require('pdf-parse');

// Load environment variables
dotenv.config();

let _ai: GoogleGenAI | null = null;
function getGeminiAI() {
  if (!_ai) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }
    _ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return _ai;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Create upload directory
const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const extension = path.extname(file.originalname);
    cb(null, `${uniqueSuffix}${extension}`);
  }
});
const upload = multer({ storage });

// Mongoose MongoDB Connection & Status
let isMongoConnected = false;
let isMockMode = true;

const RequirementSourceSchema = new Schema({
  sourceType: { type: String, required: true }, // "FRD" | "BRD" | "JIRA_TICKET"
  title: { type: String, required: true },
  rawContent: { type: String, required: true },
  jiraKey: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

const RequirementSourceModel = (mongoose.models.RequirementSource || mongoose.model('RequirementSource', RequirementSourceSchema)) as any;

const TestCaseSchema = new Schema({
  title: { type: String, required: true },
  sourceIds: [{ type: Schema.Types.ObjectId, ref: 'RequirementSource' }],
  steps: [{
    stepNumber: { type: Number, required: true },
    description: { type: String, required: true },
    actionType: { type: String, required: true },
    targetHint: { type: String, required: true },
    expectedOutcome: { type: String, required: true }
  }],
  status: { type: String, default: 'not_run' }, // "not_run" | "passed" | "failed" | "blocked"
  createdAt: { type: Date, default: Date.now }
});

const TestCaseModel = (mongoose.models.TestCase || mongoose.model('TestCase', TestCaseSchema)) as any;

const RunSchema = new Schema({
  targetUrl: { type: String, required: true },
  credentials: {
    username: { type: String, default: '' },
    password: { type: String, default: '' }
  },
  testCaseIds: [{ type: Schema.Types.ObjectId, ref: 'TestCase' }],
  status: { type: String, default: 'running' }, // "running" | "completed" | "failed"
  results: [{
    testCaseId: { type: Schema.Types.ObjectId, ref: 'TestCase' },
    status: { type: String, default: 'not_run' },
    steps: [{
      stepNumber: { type: Number },
      description: { type: String },
      status: { type: String }, // "success" | "failed" | "blocked" | "warning" | "pending"
      screenshotRef: { type: String },
      aiNote: { type: String }
    }]
  }],
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
  createdAt: { type: Date, default: Date.now }
});

const RunModel = (mongoose.models.Run || mongoose.model('Run', RunSchema)) as any;

async function connectToDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn('⚠️ MONGODB_URI is not set. Running in Local Mock Persistence Mode.');
    isMongoConnected = false;
    isMockMode = true;
    return;
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    isMongoConnected = true;
    isMockMode = false;
    console.log('✅ Connected to MongoDB successfully.');
  } catch (error) {
    console.error('❌ Failed to connect to MongoDB:', error);
    console.warn('⚠️ Falling back to Local Mock Persistence Mode.');
    isMongoConnected = false;
    isMockMode = true;
  }
}

// Security Helpers for Encryption/Decryption and Sanitization
function getEncryptionKey() {
  const rawKey = process.env.ENCRYPTION_KEY || 'default_secret_encryption_key_32_characters_long_for_aes';
  return crypto.createHash('sha256').update(rawKey).digest();
}

function encrypt(text: string): string {
  if (!text) return '';
  try {
    const key = getEncryptionKey();
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return iv.toString('hex') + ':' + encrypted;
  } catch (err) {
    console.error('Encryption error:', err);
    return '';
  }
}

function decrypt(encryptedText: string): string {
  if (!encryptedText) return '';
  try {
    const parts = encryptedText.split(':');
    if (parts.length !== 2) {
      return encryptedText;
    }
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[0], 'hex');
    const encrypted = Buffer.from(parts[1], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    let decrypted = decipher.update(encrypted, undefined, 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    console.error('Decryption error:', err);
    return encryptedText;
  }
}

function sanitizeRun(run: any) {
  if (!run) return run;
  try {
    const runObj = typeof run.toObject === 'function' ? run.toObject() : JSON.parse(JSON.stringify(run));
    if (runObj.credentials) {
      runObj.hasCredentials = !!(runObj.credentials.username || runObj.credentials.password);
      delete runObj.credentials;
    } else {
      runObj.hasCredentials = false;
    }
    return runObj;
  } catch (err) {
    console.error('Error sanitizing run:', err);
    return run;
  }
}

// In-memory data fallback
const mockRequirementSources: any[] = [];
const mockTestCases: any[] = [];
const mockRuns: any[] = [];

// Helper functions for RequirementSource
async function createRequirementSource(data: any) {
  if (isMongoConnected) {
    const source = new RequirementSourceModel(data);
    const saved = await source.save();
    return saved.toObject();
  } else {
    const source = {
      _id: 'mock_src_' + Math.random().toString(36).substring(2, 11),
      ...data,
      createdAt: new Date().toISOString()
    };
    mockRequirementSources.push(source);
    return source;
  }
}

async function getAllRequirementSources() {
  if (isMongoConnected) {
    return await RequirementSourceModel.find().sort({ createdAt: -1 }).lean();
  } else {
    return [...mockRequirementSources].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

async function getRequirementSourceById(id: string) {
  if (isMongoConnected) {
    if (mongoose.isValidObjectId(id)) {
      return await RequirementSourceModel.findById(id).lean();
    }
    return null;
  } else {
    return mockRequirementSources.find(s => s._id === id) || null;
  }
}

// Helper functions for TestCase
async function createTestCase(data: any) {
  if (isMongoConnected) {
    const testCase = new TestCaseModel(data);
    const saved = await testCase.save();
    return saved.toObject();
  } else {
    const testCase = {
      _id: 'mock_tc_' + Math.random().toString(36).substring(2, 11),
      ...data,
      createdAt: new Date().toISOString()
    };
    mockTestCases.push(testCase);
    return testCase;
  }
}

async function getAllTestCases() {
  if (isMongoConnected) {
    return await TestCaseModel.find().sort({ createdAt: -1 }).lean();
  } else {
    return [...mockTestCases].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

async function getTestCaseById(id: string) {
  if (isMongoConnected) {
    if (mongoose.isValidObjectId(id)) {
      return await TestCaseModel.findById(id).lean();
    }
    return null;
  } else {
    return mockTestCases.find(t => t._id === id) || null;
  }
}

// Helper functions for Run
async function createRun(data: any) {
  const runData = { ...data };
  if (runData.credentials) {
    runData.credentials = {
      username: encrypt(runData.credentials.username || ''),
      password: encrypt(runData.credentials.password || '')
    };
  }
  if (isMongoConnected) {
    const run = new RunModel(runData);
    const saved = await run.save();
    return saved.toObject();
  } else {
    const run = {
      _id: 'mock_run_' + Math.random().toString(36).substring(2, 11),
      ...runData,
      status: runData.status || 'running',
      results: runData.results || [],
      createdAt: new Date().toISOString()
    };
    mockRuns.push(run);
    return run;
  }
}

async function getAllRuns() {
  if (isMongoConnected) {
    return await RunModel.find().populate('testCaseIds').sort({ createdAt: -1 }).lean();
  } else {
    return [...mockRuns].map(run => {
      const populatedTestCases = (run.testCaseIds || []).map((id: string) => mockTestCases.find(t => t._id === id)).filter(Boolean);
      return { ...run, testCases: populatedTestCases };
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

async function getRunById(id: string) {
  if (isMongoConnected) {
    if (mongoose.isValidObjectId(id)) {
      return await RunModel.findById(id).populate('testCaseIds').lean();
    }
    return null;
  } else {
    const run = mockRuns.find(r => r._id === id) || null;
    if (run) {
      const populatedTestCases = (run.testCaseIds || []).map((tcId: string) => mockTestCases.find(t => t._id === tcId)).filter(Boolean);
      return { ...run, testCases: populatedTestCases };
    }
    return null;
  }
}

async function updateRun(id: string, updateData: any) {
  const dataToUpdate = { ...updateData };
  if (dataToUpdate.credentials) {
    dataToUpdate.credentials = {
      username: encrypt(dataToUpdate.credentials.username || ''),
      password: encrypt(dataToUpdate.credentials.password || '')
    };
  }
  if (isMongoConnected) {
    if (mongoose.isValidObjectId(id)) {
      return await RunModel.findByIdAndUpdate(id, dataToUpdate, { new: true }).populate('testCaseIds').lean();
    }
    return null;
  } else {
    const idx = mockRuns.findIndex(r => r._id === id);
    if (idx !== -1) {
      mockRuns[idx] = { ...mockRuns[idx], ...dataToUpdate };
      const run = mockRuns[idx];
      const populatedTestCases = (run.testCaseIds || []).map((tcId: string) => mockTestCases.find(t => t._id === tcId)).filter(Boolean);
      return { ...run, testCases: populatedTestCases };
    }
    return null;
  }
}

async function extractTextFromFile(filename: string): Promise<string> {
  if (!filename) return '';
  const filePath = path.join(process.cwd(), 'uploads', filename);
  if (!fs.existsSync(filePath)) {
    console.warn(`File not found: ${filePath}`);
    return '';
  }

  try {
    const extension = path.extname(filename).toLowerCase();
    if (extension === '.pdf') {
      const dataBuffer = fs.readFileSync(filePath);
      const parsed = await pdf(dataBuffer);
      return parsed.text || '';
    } else if (extension === '.txt') {
      return fs.readFileSync(filePath, 'utf-8');
    }
  } catch (err) {
    console.error(`Error parsing file ${filename}:`, err);
  }
  return '';
}

// Express & Server setup
const app = express();
const server = http.createServer(app);
const io = new SocketServer(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Intercept Socket.io emits to automatically sanitize run objects
const originalEmit = io.emit;
io.emit = function (event: string, ...args: any[]) {
  if (event === 'run_created' || event === 'run_updated') {
    if (args[0]) {
      args[0] = sanitizeRun(args[0]);
    }
  }
  return originalEmit.apply(io, [event, ...args]);
};

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static uploads
app.use('/uploads', express.static(uploadDir));

// Socket.io Handlers
io.on('connection', (socket) => {
  console.log(`Socket client connected: ${socket.id}`);

  socket.on('join', (runId) => {
    socket.join(runId);
    console.log(`Socket ${socket.id} joined room ${runId}`);
  });

  socket.on('disconnect', () => {
    console.log(`Socket client disconnected: ${socket.id}`);
  });
});

// REST Endpoints
app.get('/api/db-status', (req, res) => {
  res.json({
    connected: isMongoConnected,
    isMock: isMockMode,
    uri: process.env.MONGODB_URI ? `${process.env.MONGODB_URI.substring(0, 15)}...` : undefined
  });
});

// Requirement Source REST Endpoints
app.get('/api/requirement-sources', async (req, res) => {
  try {
    const sources = await getAllRequirementSources();
    res.json(sources);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve requirement sources', details: err.message });
  }
});

app.post('/api/requirement-sources', async (req, res) => {
  try {
    const { sourceType, title, rawContent } = req.body;
    if (!sourceType || !title || !rawContent) {
      res.status(400).json({ error: 'Missing required fields: sourceType, title, or rawContent' });
      return;
    }
    const source = await createRequirementSource({ sourceType, title, rawContent });
    res.status(201).json(source);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create requirement source', details: err.message });
  }
});

app.post('/api/requirement-sources/jira', async (req, res) => {
  try {
    const { jiraKey } = req.body;
    if (!jiraKey) {
      res.status(400).json({ error: 'Missing jiraKey in request' });
      return;
    }

    let domain = process.env.JIRA_DOMAIN || '';
    const email = process.env.JIRA_EMAIL;
    const apiToken = process.env.JIRA_API_TOKEN;

    // Clean up domain to extract hostname (e.g. from a full board/project URL)
    if (domain) {
      try {
        let cleanDomain = domain.trim();
        if (!cleanDomain.startsWith('http://') && !cleanDomain.startsWith('https://')) {
          cleanDomain = 'https://' + cleanDomain;
        }
        const urlObj = new URL(cleanDomain);
        domain = urlObj.hostname;
      } catch (e) {
        domain = domain.replace(/^https?:\/\//i, '').split('/')[0].trim();
      }
    }

    let title = '';
    let rawContent = '';

    if (domain && email && apiToken) {
      console.log(`Fetching JIRA ticket ${jiraKey} from JIRA Cloud...`);
      try {
        const authHeader = 'Basic ' + Buffer.from(`${email}:${apiToken}`).toString('base64');
        const response = await fetch(`https://${domain}/rest/api/3/issue/${jiraKey}`, {
          method: 'GET',
          headers: {
            'Authorization': authHeader,
            'Accept': 'application/json'
          }
        });

        if (!response.ok) {
          throw new Error(`JIRA API responded with HTTP ${response.status}`);
        }

        const data = await response.json() as any;
        title = data.fields?.summary || `Jira: ${jiraKey}`;
        
        if (data.fields?.description) {
          if (typeof data.fields.description === 'string') {
            rawContent = data.fields.description;
          } else if (data.fields.description.content) {
            const extractText = (node: any): string => {
              if (node.type === 'text') return node.text || '';
              if (node.content) return node.content.map(extractText).join(' ');
              return '';
            };
            rawContent = data.fields.description.content.map(extractText).join('\n');
          }
        } else {
          rawContent = `Jira Ticket details for ${jiraKey}.\nNo description text provided.`;
        }
      } catch (err: any) {
        console.error(`Real JIRA fetch failed, using fallback mock: ${err.message}`);
        title = `Feature: User Profile Dashboard [${jiraKey}]`;
        rawContent = `Title: As a registered customer, I want to edit my personal profile so that I can keep my information up to date.

Acceptance Criteria:
1. User must navigate to the profile dashboard page.
2. User clicks the "Edit Profile" button to unlock form fields.
3. User enters new profile details (e.g. typing "Jane Doe" into Full Name, and "jane@example.com" into Email field).
4. User clicks "Save Changes" button.
5. Verify success alert/modal is visible.`;
      }
    } else {
      console.log(`JIRA env credentials not fully configured. Simulating demo JIRA ticket ${jiraKey} with high fidelity mock.`);
      title = `Feature: User Profile Dashboard [${jiraKey}]`;
      rawContent = `Title: As a registered customer, I want to edit my personal profile so that I can keep my information up to date.

Acceptance Criteria:
1. User must navigate to the profile dashboard page.
2. User clicks the "Edit Profile" button to unlock form fields.
3. User enters new profile details (e.g. typing "Jane Doe" into Full Name, and "jane@example.com" into Email field).
4. User clicks "Save Changes" button.
5. Verify success alert/modal is visible.`;
    }

    const newSource = await createRequirementSource({
      sourceType: 'JIRA_TICKET',
      title,
      rawContent,
      jiraKey
    });

    res.status(201).json(newSource);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch JIRA ticket', details: err.message });
  }
});

// Test Case REST Endpoints
app.get('/api/test-cases', async (req, res) => {
  try {
    const testCases = await getAllTestCases();
    res.json(testCases);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve test cases', details: err.message });
  }
});

app.post('/api/test-cases', async (req, res) => {
  try {
    const { title, steps, sourceIds } = req.body;
    if (!title || !steps || !Array.isArray(steps)) {
      res.status(400).json({ error: 'Missing required fields: title or steps array' });
      return;
    }
    const testCase = await createTestCase({ title, steps, sourceIds: sourceIds || [], status: 'not_run' });
    res.status(201).json(testCase);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create testcase', details: err.message });
  }
});

app.post('/api/test-cases/generate', async (req, res) => {
  try {
    const { sourceIds } = req.body;
    if (!sourceIds || !Array.isArray(sourceIds) || sourceIds.length === 0) {
      res.status(400).json({ error: 'Missing or invalid sourceIds array' });
      return;
    }

    const sources: any[] = [];
    for (const id of sourceIds) {
      const src = await getRequirementSourceById(id);
      if (src) sources.push(src);
    }

    if (sources.length === 0) {
      res.status(404).json({ error: 'No requirement sources found matching provided IDs' });
      return;
    }

    const requirementsDoc = sources.map(s => `[SourceType: ${s.sourceType}, Title: ${s.title}]\n${s.rawContent}`).join('\n\n');

    let generatedTestCases: any[] = [];
    const geminiKey = process.env.GEMINI_API_KEY;

    if (geminiKey) {
      try {
        console.log('Generating TestCases with Gemini API...');
        const systemPrompt = `You are a Senior QA Architect. Your task is to analyze requirements sources and generate concrete, structured, executable Test Cases.
Return ONLY a valid JSON array of objects, where each object represents a TestCase.
The output MUST strictly match this JSON schema structure:
[
  {
    "title": "Clear descriptive title of the test case",
    "steps": [
      {
        "stepNumber": number,
        "description": "Clean step action description",
        "actionType": "navigate" | "click" | "type" | "verify",
        "targetHint": "A descriptive hint of the page or UI element",
        "expectedOutcome": "What should happen if successful"
      }
    ]
  }
]`;

        const response = await getGeminiAI().models.generateContent({
          model: 'gemini-3.5-flash',
          contents: `Requirements text to process:\n${requirementsDoc}`,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  steps: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        stepNumber: { type: Type.INTEGER },
                        description: { type: Type.STRING },
                        actionType: { type: Type.STRING },
                        targetHint: { type: Type.STRING },
                        expectedOutcome: { type: Type.STRING }
                      },
                      required: ["stepNumber", "description", "actionType", "targetHint", "expectedOutcome"]
                    }
                  }
                },
                required: ["title", "steps"]
              }
            }
          }
        });

        const text = response.text || '[]';
        generatedTestCases = JSON.parse(text.trim());
      } catch (geminiErr: any) {
        console.error('Gemini test case generation failed, using local generator:', geminiErr.message);
      }
    }

    if (generatedTestCases.length === 0) {
      console.log('Generating local mock TestCases from requirement content...');
      generatedTestCases = [{
        title: `Validation Test for: ${sources[0].title}`,
        steps: [
          {
            stepNumber: 1,
            description: 'Navigate to target dashboard page',
            actionType: 'navigate',
            targetHint: 'Dashboard Profile',
            expectedOutcome: 'Profile dashboard view is successfully visible'
          },
          {
            stepNumber: 2,
            description: 'Click on the Edit Profile action button',
            actionType: 'click',
            targetHint: 'Edit Profile button',
            expectedOutcome: 'Form fields become editable'
          },
          {
            stepNumber: 3,
            description: 'Type "Jane Doe" into the name input field',
            actionType: 'type',
            targetHint: 'Full Name Input',
            expectedOutcome: 'Input field value matches new entered text'
          },
          {
            stepNumber: 4,
            description: 'Click Save Changes button to persist info',
            actionType: 'click',
            targetHint: 'Save changes',
            expectedOutcome: 'Saving loader starts and completes successfully'
          },
          {
            stepNumber: 5,
            description: 'Verify success alert notification dialog is displayed',
            actionType: 'verify',
            targetHint: 'Success Modal alert',
            expectedOutcome: 'Success message is present in layout'
          }
        ]
      }];
    }

    const savedTestCases = [];
    for (const tc of generatedTestCases) {
      const saved = await createTestCase({
        title: tc.title,
        steps: tc.steps,
        sourceIds,
        status: 'not_run'
      });
      savedTestCases.push(saved);
    }

    res.status(201).json(savedTestCases);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to generate test cases', details: err.message });
  }
});

// POST generate test cases from selected requirement sources
app.post('/api/runs/generate-test-cases', async (req, res) => {
  try {
    const { requirementSourceIds } = req.body;
    if (!requirementSourceIds || !Array.isArray(requirementSourceIds) || requirementSourceIds.length === 0) {
      res.status(400).json({ error: 'Missing or invalid requirementSourceIds array' });
      return;
    }

    const sources: any[] = [];
    for (const id of requirementSourceIds) {
      const src = await getRequirementSourceById(id);
      if (src) sources.push(src);
    }

    if (sources.length === 0) {
      res.status(404).json({ error: 'No requirement sources found matching provided IDs' });
      return;
    }

    const requirementsDoc = sources.map(s => `[SourceType: ${s.sourceType}, Title: ${s.title}]\n${s.rawContent}`).join('\n\n');

    let generatedTestCases: any[] = [];
    const openrouterKey = process.env.OPENROUTER_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;

    const systemPrompt = `You are a Senior QA Architect. Your task is to analyze requirements sources and generate concrete, structured, executable Test Cases.
Return ONLY a valid JSON array of objects representing several distinct, named test cases, not one big checklist, each covering one specific behavior implied by the requirements.
Do not include any introductory or concluding text, explanations, or Markdown formatting backticks.

The output MUST strictly match this JSON schema structure:
[
  {
    "title": "Clear descriptive title of the test case, e.g. TC-01: Login fails with an incorrect password",
    "steps": [
      {
        "stepNumber": number,
        "description": "Clean step action description",
        "actionType": "navigate" | "click" | "type" | "verify",
        "targetHint": "A descriptive hint of the page or UI element",
        "expectedOutcome": "What should happen if successful"
      }
    ]
  }
]`;

    // Try OpenRouter (anthropic/claude-sonnet-5) first as requested
    if (openrouterKey) {
      try {
        console.log('Attempting test case generation with OpenRouter (anthropic/claude-sonnet-5)...');
        const openrouterPayload = {
          model: 'anthropic/claude-sonnet-5',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: `Requirements text to process:\n${requirementsDoc}` }
          ],
          max_tokens: 4000
        };

        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${openrouterKey}`,
            'HTTP-Referer': 'https://ai.studio/build',
            'X-Title': 'QA-Agent App'
          },
          body: JSON.stringify(openrouterPayload)
        });

        if (response.ok) {
          const data = (await response.json()) as any;
          let textContent = data.choices?.[0]?.message?.content || '';
          
          const jsonMatch = textContent.match(/\[\s*\{[\s\S]*\}\s*\]/);
          if (jsonMatch) {
            textContent = jsonMatch[0];
          }

          generatedTestCases = JSON.parse(textContent.trim());
          console.log('Successfully generated test cases using OpenRouter!');
        } else {
          const errText = await response.text();
          console.error(`OpenRouter error: ${response.status} - ${errText}`);
        }
      } catch (orErr: any) {
        console.error('OpenRouter test case generation failed, falling back:', orErr.message);
      }
    }

    // Fallback to Gemini if OpenRouter is not set or failed
    if (generatedTestCases.length === 0 && geminiKey) {
      try {
        console.log('Falling back to Gemini API (gemini-3.5-flash)...');
        const response = await getGeminiAI().models.generateContent({
          model: 'gemini-3.5-flash',
          contents: `Requirements text to process:\n${requirementsDoc}`,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  steps: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        stepNumber: { type: Type.INTEGER },
                        description: { type: Type.STRING },
                        actionType: { type: Type.STRING },
                        targetHint: { type: Type.STRING },
                        expectedOutcome: { type: Type.STRING }
                      },
                      required: ["stepNumber", "description", "actionType", "targetHint", "expectedOutcome"]
                    }
                  }
                },
                required: ["title", "steps"]
              }
            }
          }
        });

        const text = response.text || '[]';
        generatedTestCases = JSON.parse(text.trim());
        console.log('Successfully generated test cases using Gemini!');
      } catch (geminiErr: any) {
        console.error('Gemini fallback generation failed:', geminiErr.message);
      }
    }

    // Heuristic Local fallback if all APIs fail
    if (generatedTestCases.length === 0) {
      console.log('Generating local mock TestCases from requirement content...');
      generatedTestCases = [
        {
          title: `TC-01: Verify core navigation and dashboard loading for ${sources[0].title}`,
          steps: [
            {
              stepNumber: 1,
              description: 'Navigate to target dashboard page',
              actionType: 'navigate',
              targetHint: 'Dashboard Profile',
              expectedOutcome: 'Profile dashboard view is successfully visible'
            },
            {
              stepNumber: 2,
              description: 'Verify dashboard displays key stats correctly',
              actionType: 'verify',
              targetHint: 'Stats container',
              expectedOutcome: 'Dashboard metrics are fully loaded and rendered'
            }
          ]
        },
        {
          title: `TC-02: Edit and save details for ${sources[0].title}`,
          steps: [
            {
              stepNumber: 1,
              description: 'Click on the Edit details button',
              actionType: 'click',
              targetHint: 'Edit Button',
              expectedOutcome: 'Form fields become editable'
            },
            {
              stepNumber: 2,
              description: 'Type details into the edit inputs',
              actionType: 'type',
              targetHint: 'Edit Input Fields',
              expectedOutcome: 'Input field value matches entered text'
            },
            {
              stepNumber: 3,
              description: 'Click Save button',
              actionType: 'click',
              targetHint: 'Save changes',
              expectedOutcome: 'Information is saved and success notification appears'
            }
          ]
        }
      ];
    }

    const savedTestCases = [];
    for (const tc of generatedTestCases) {
      const saved = await createTestCase({
        title: tc.title,
        steps: tc.steps,
        sourceIds: requirementSourceIds,
        status: 'not_run'
      });
      savedTestCases.push(saved);
    }

    res.status(201).json(savedTestCases);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to generate test cases', details: err.message });
  }
});

// GET all runs
app.get('/api/runs', async (req, res) => {
  try {
    const runs = await getAllRuns();
    res.json(runs.map(r => sanitizeRun(r)));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve runs', details: err.message });
  }
});

// GET single run by ID
app.get('/api/runs/:id', async (req, res) => {
  try {
    const run = await getRunById(req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Run not found' });
      return;
    }
    res.json(sanitizeRun(run));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve run details', details: err.message });
  }
});

// POST create a run
app.post('/api/runs', async (req, res) => {
  try {
    const { targetUrl, testCaseIds, username, password } = req.body;

    if (!targetUrl || !testCaseIds || !Array.isArray(testCaseIds) || testCaseIds.length === 0) {
      res.status(400).json({ error: 'Missing required fields: targetUrl or testCaseIds array' });
      return;
    }

    const newRunData = {
      targetUrl,
      testCaseIds,
      credentials: {
        username: username || '',
        password: password || ''
      },
      status: 'running',
      results: [],
      startedAt: new Date().toISOString()
    };

    const savedRun = await createRun(newRunData);
    
    // Broadcast real-time update that a new run was created
    io.emit('run_created', savedRun);

    // Fetch fully populated run for background agent execution
    const runForAgent = await getRunById(savedRun._id.toString());
    if (runForAgent && runForAgent.credentials) {
      runForAgent.credentials = {
        username: decrypt(runForAgent.credentials.username || ''),
        password: decrypt(runForAgent.credentials.password || '')
      };
    }

    // Launch background browser agent asynchronously immediately on run creation!
    runAgent(savedRun._id.toString(), runForAgent || savedRun, updateRun, io)
      .then(() => {
        console.log(`[Server] Asymmetric run execution finished for runId: ${savedRun._id}`);
      })
      .catch((err) => {
        console.error(`[Server] Asymmetric run execution encountered a fatal error for runId: ${savedRun._id}:`, err);
      });

    res.status(201).json(sanitizeRun(savedRun));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create and start run', details: err.message });
  }
});

// POST generate checklist from instructions & uploaded files
app.post('/api/runs/:id/generate-checklist', async (req, res) => {
  try {
    const runId = req.params.id;
    const run = await getRunById(runId);
    if (!run) {
      res.status(404).json({ error: 'Run not found' });
      return;
    }

    // 1. Extract file text if supporting file is uploaded
    let docText = '';
    if (run.documentFilename) {
      docText = await extractTextFromFile(run.documentFilename);
    }

    const instructions = run.instructionsText || '';
    let generatedSteps: any[] = [];
    const openrouterKey = process.env.OPENROUTER_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    let isMockAI = false;
    let exactRequestFormatUsed: any = null;

    const systemPrompt = `You are an expert QA Engineer. Your task is to analyze plain-English testing instructions and a supporting requirements document (if provided), and generate a structured step-by-step QA checklist.

Return ONLY a valid JSON array of objects representing the testing steps. Do not include any introductory or concluding text, explanations, or Markdown formatting backticks.

The output MUST strictly match this TypeScript interface structure:
interface QAStep {
  stepNumber: number;
  description: string; // Plain English description of the testing step
  actionType: 'navigate' | 'click' | 'type' | 'verify';
  targetHint: string; // A plain-English description/hint of the page or UI element (e.g. "Login Button", "Homepage input", "Dashboard menu")
  expectedOutcome: string; // What should be true if this step succeeds
}`;

    const userContent = `Testing Instructions:
${instructions}

${docText ? `Supporting Document Text:\n${docText}` : ''}

Target Application URL:
${run.targetUrl}`;

    // Try Gemini API first (highly reliable, free in AI Studio and prevents 402 errors)
    if (geminiKey) {
      try {
        console.log('Attempting checklist generation with Gemini API (gemini-3.5-flash)...');
        const response = await getGeminiAI().models.generateContent({
          model: 'gemini-3.5-flash',
          contents: userContent,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  stepNumber: { type: Type.INTEGER },
                  description: { type: Type.STRING },
                  actionType: { type: Type.STRING },
                  targetHint: { type: Type.STRING },
                  expectedOutcome: { type: Type.STRING }
                },
                required: ["stepNumber", "description", "actionType", "targetHint", "expectedOutcome"]
              }
            }
          }
        });

        const textContent = response.text || '';
        generatedSteps = JSON.parse(textContent.trim());
        console.log('Successfully generated checklist using Gemini API!');
        exactRequestFormatUsed = {
          endpoint: 'GoogleGenAI: gemini-3.5-flash',
          headers: { 'User-Agent': 'aistudio-build' },
          payload: {
            model: 'gemini-3.5-flash',
            config: { responseMimeType: 'application/json' }
          }
        };
      } catch (geminiErr: any) {
        console.error('Gemini checklist generation failed, trying OpenRouter...', geminiErr);
      }
    }

    // Try OpenRouter as fallback
    if (generatedSteps.length === 0 && openrouterKey) {
      const candidateModels = [
        'anthropic/claude-sonnet-5',
        'anthropic/claude-3-haiku',
        'anthropic/claude-3-5-sonnet',
        'anthropic/claude-3.5-sonnet'
      ];

      let lastError: any = null;
      let successModel = '';

      for (const modelName of candidateModels) {
        try {
          console.log(`Attempting OpenRouter request with model: ${modelName}`);
          const openrouterPayload = {
            model: modelName,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userContent }
            ],
            max_tokens: 3000
          };

          const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${openrouterKey}`,
              'HTTP-Referer': 'https://ai.studio/build',
              'X-Title': 'QA-Agent App'
            },
            body: JSON.stringify(openrouterPayload)
          });

          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`OpenRouter responded with status ${response.status} for model ${modelName}: ${errText}`);
          }

          const data = (await response.json()) as any;
          let textContent = data.choices?.[0]?.message?.content || '';
          
          const jsonMatch = textContent.match(/\[\s*\{[\s\S]*\}\s*\]/);
          if (jsonMatch) {
            textContent = jsonMatch[0];
          }

          generatedSteps = JSON.parse(textContent.trim());
          successModel = modelName;
          console.log(`Successfully generated checklist using model: ${modelName}`);
          exactRequestFormatUsed = {
            endpoint: 'https://openrouter.ai/api/v1/chat/completions',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer OPENROUTER_API_KEY'
            },
            payload: openrouterPayload
          };
          break;
        } catch (attemptErr: any) {
          console.error(`Attempt failed for model ${modelName}:`, attemptErr.message);
          lastError = attemptErr;
        }
      }
    }

    // Heuristic Local fallback if all APIs fail
    if (generatedSteps.length === 0) {
      console.warn('⚠️ All checklist generation APIs failed. Generating mock checklist from instructions.');
      isMockAI = true;
      
      const lines = instructions.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      let stepNum = 1;
      
      for (const line of lines) {
        const cleanLine = line.replace(/^\d+[\.\s\-)]+/, '').trim();
        if (!cleanLine) continue;

        let actionType = 'verify';
        let targetHint = 'Page Element';
        
        const lower = cleanLine.toLowerCase();
        if (lower.includes('navigate') || lower.includes('visit') || lower.includes('open') || lower.includes('go to')) {
          actionType = 'navigate';
          targetHint = 'Target URL / Path';
        } else if (lower.includes('click') || lower.includes('press') || lower.includes('tap')) {
          actionType = 'click';
          targetHint = cleanLine.match(/(?:click|press|tap)\s+(?:the\s+)?["']?([a-zA-Z0-9\s_\-]+)["']?/i)?.[1] || 'Button';
        } else if (lower.includes('type') || lower.includes('enter') || lower.includes('input') || lower.includes('fill')) {
          actionType = 'type';
          targetHint = cleanLine.match(/(?:type|enter|input|fill)\s+(?:in\s+)?(?:the\s+)?["']?([a-zA-Z0-9\s_\-]+)["']?/i)?.[1] || 'Input Field';
        } else if (lower.includes('verify') || lower.includes('check') || lower.includes('ensure') || lower.includes('see')) {
          actionType = 'verify';
          targetHint = 'Expected Visual State';
        }

        generatedSteps.push({
          stepNumber: stepNum++,
          description: cleanLine,
          actionType,
          targetHint,
          expectedOutcome: `Successfully performed task: ${cleanLine}`
        });
      }

      if (generatedSteps.length === 0) {
        generatedSteps.push({
          stepNumber: 1,
          description: `Navigate to target website and check status.`,
          actionType: 'navigate',
          targetHint: 'Homepage',
          expectedOutcome: 'Homepage loads successfully.'
        });
      }
    }

    // Save generated checklist
    const updatedRun = await updateRun(runId, {
      generatedChecklist: generatedSteps,
      status: 'checklist_ready'
    });

    const sanitizedRun = sanitizeRun(updatedRun);
    io.emit('run_updated', sanitizedRun);

    res.json({
      success: true,
      run: sanitizedRun,
      isMockAI,
      exactRequestFormatUsed
    });

  } catch (err: any) {
    console.error('Checklist generation error:', err);
    res.status(500).json({ error: 'Failed to generate checklist', details: err.message });
  }
});

// PUT update run details (e.g. modified checklist, starting run)
app.put('/api/runs/:id', async (req, res) => {
  try {
    const runId = req.params.id;
    const run = await getRunById(runId);
    if (!run) {
      res.status(404).json({ error: 'Run not found' });
      return;
    }

    const updated = await updateRun(runId, req.body);
    
    // Broadcast real-time update
    io.emit('run_updated', updated);

    res.json(sanitizeRun(updated));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update run details', details: err.message });
  }
});

// POST start browser automation run asynchronously
app.post('/api/runs/:id/start', async (req, res) => {
  try {
    const runId = req.params.id;
    const run = await getRunById(runId);
    if (!run) {
      res.status(404).json({ error: 'Run not found' });
      return;
    }

    // Set run status to 'running' and clear any existing execution steps to start fresh
    const updated = await updateRun(runId, {
      status: 'running',
      steps: []
    });

    // Broadcast update to all listeners
    io.emit('run_updated', updated);

    // Decrypt credentials for the background execution runner
    const runForAgent = await getRunById(runId);
    if (runForAgent && runForAgent.credentials) {
      runForAgent.credentials = {
        username: decrypt(runForAgent.credentials.username || ''),
        password: decrypt(runForAgent.credentials.password || '')
      };
    }

    // Run the background browser agent asynchronously with decrypted credentials
    runAgent(runId, runForAgent || updated, updateRun, io)
      .then(() => {
        console.log(`[Server] Asymmetric run execution finished for runId: ${runId}`);
      })
      .catch((err) => {
        console.error(`[Server] Asymmetric run execution encountered a fatal error for runId: ${runId}:`, err);
      });

    // Respond 202 immediately as requested
    res.status(202).json({
      message: 'Automation execution started in the background successfully.',
      run: sanitizeRun(updated)
    });
  } catch (err: any) {
    console.error(`[Server] Error starting run ${req.params.id}:`, err);
    res.status(500).json({ error: 'Failed to initiate browser automation run', details: err.message });
  }
});

// Start-up sequence
async function startServer() {
  await connectToDatabase();

  const PORT = 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Server listening on http://localhost:${PORT}`);
  });
}

startServer();

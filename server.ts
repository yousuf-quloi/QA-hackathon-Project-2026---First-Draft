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

const RunSchema = new Schema({
  title: { type: String, required: true },
  targetUrl: { type: String, required: true },
  instructionsText: { type: String, required: true },
  documentFilename: { type: String, default: '' },
  credentials: {
    username: { type: String, default: '' },
    password: { type: String, default: '' }
  },
  generatedChecklist: { type: Array, default: [] },
  status: { type: String, default: 'draft' },
  steps: { type: Array, default: [] },
  report: { type: Object, default: null },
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
const mockRuns: any[] = [];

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
      _id: 'mock_' + Math.random().toString(36).substring(2, 11),
      ...runData,
      generatedChecklist: [],
      status: 'draft',
      steps: [],
      createdAt: new Date().toISOString()
    };
    mockRuns.push(run);
    return run;
  }
}

async function getAllRuns() {
  if (isMongoConnected) {
    return await RunModel.find().sort({ createdAt: -1 }).lean();
  } else {
    return [...mockRuns].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

async function getRunById(id: string) {
  if (isMongoConnected) {
    if (mongoose.isValidObjectId(id)) {
      return await RunModel.findById(id).lean();
    }
    // Fallback if client queries a mock ID or invalid mongo ID
    return null;
  } else {
    return mockRuns.find(r => r._id === id) || null;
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
      return await RunModel.findByIdAndUpdate(id, dataToUpdate, { new: true }).lean();
    }
    return null;
  } else {
    const idx = mockRuns.findIndex(r => r._id === id);
    if (idx !== -1) {
      mockRuns[idx] = { ...mockRuns[idx], ...dataToUpdate };
      return mockRuns[idx];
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

// POST create a run with optional supporting document
app.post('/api/runs', upload.single('documentFile'), async (req, res) => {
  try {
    const { title, targetUrl, instructionsText, username, password } = req.body;

    if (!title || !targetUrl || !instructionsText) {
      res.status(400).json({ error: 'Missing required fields: title, targetUrl, or instructionsText' });
      return;
    }

    const documentFilename = req.file ? req.file.filename : '';

    const newRunData = {
      title,
      targetUrl,
      instructionsText,
      documentFilename,
      credentials: {
        username: username || '',
        password: password || ''
      },
      generatedChecklist: [],
      status: 'draft',
      steps: []
    };

    const savedRun = await createRun(newRunData);
    
    // Broadcast real-time update that a new run was created (automatically sanitized by io.emit wrapper)
    io.emit('run_created', savedRun);

    res.status(201).json(sanitizeRun(savedRun));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create run', details: err.message });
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

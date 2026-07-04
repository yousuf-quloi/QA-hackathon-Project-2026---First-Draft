# QA-Agent: AI-Powered QA Verification Agent

An advanced, full-stack automated QA testing agent designed to read system requirement documents or text instructions, translate them into an editable, structured QA verification checklist, and execute the verification steps inside a real browser environment (using Playwright and Gemini/Claude) while outputting interactive reports.

## Features

- **Dashboard**: Features a dynamic stat row with high-contrast indicator cards showing total QA runs, run pass rate, average system confidence, and requirements coverage.
- **Requirement Mapping**: Generates step-by-step checklists directly from uploaded PDF/text requirements or instructions.
- **Browser Automation**: Automatically drives a headful/headless browser to click, type, navigate, and verify page elements.
- **Security-First Architecture**: Strictly secures customer credentials with AES-256 encryption in MongoDB using `ENCRYPTION_KEY`. Raw login parameters are filtered out of all API responses and WebSocket broadcasts to protect data.
- **Interactive Reports**: Contains high-contrast visual evaluation reports with pass/fail badges, confidence scores, requirement results, discrepancy analysis, and action logs with screenshots.

---

## Environment Variables

To run this application, make sure to configure the following environment variables in your `.env` file (copied from `.env.example`):

| Variable Name | Description | Example / Note |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Required for Gemini AI API calls and browser vision analyses. | `AIzaSy...` |
| `MONGODB_URI` | Connection URI to your MongoDB Database. Defaults to local mock persistence if not provided. | `mongodb+srv://...` |
| `OPENROUTER_API_KEY` | Used to authenticate completions (e.g. Claude 3.5 Sonnet) for checklist generation. | `sk-or-v1-...` |
| `ENCRYPTION_KEY` | Key used to encrypt target credentials using AES-256-CBC. | Any secure 32-character key |

---

## Local Development & Setup

Follow these simple steps to set up and launch the application locally:

### 1. Clone & Install Dependencies
```bash
# Install NPM packages
npm install
```

### 2. Configure Environment Keys
Create a `.env` file at the project root based on `.env.example`:
```bash
cp .env.example .env
```
Fill in your `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `ENCRYPTION_KEY`, and optional `MONGODB_URI`.

### 3. Start Development Server
This boots up the Node.js Express server on port `3000` with the Vite frontend middleware:
```bash
npm run dev
```

### 4. Build & Run in Production Mode
Compile the bundle using Vite and Esbuild, and boot the application:
```bash
# Build the client & server bundles
npm run build

# Start the compiled bundle
npm start
```

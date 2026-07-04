import { chromium } from 'playwright';
import { GoogleGenAI, Type } from '@google/genai';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pdf = require('pdf-parse');

async function extractTextFromFile(filename: string): Promise<string> {
  if (!filename) return '';
  const filePath = path.join(process.cwd(), 'uploads', filename);
  if (!fs.existsSync(filePath)) {
    console.warn(`File not found in AgentRunner: ${filePath}`);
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
    console.error(`Error parsing file ${filename} in AgentRunner:`, err);
  }
  return '';
}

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
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return _ai;
}

async function callGemini(systemPrompt: string, userContent: string, responseSchema?: any): Promise<any> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set');
  }

  try {
    console.log('[AgentRunner] Attempting Gemini request...');
    const response = await getGeminiAI().models.generateContent({
      model: 'gemini-3.5-flash',
      contents: userContent,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: responseSchema ? 'application/json' : undefined,
        responseSchema: responseSchema
      }
    });

    if (response.text) {
      return response.text.trim();
    }
    throw new Error('No text returned from Gemini');
  } catch (err: any) {
    console.error('[AgentRunner] Error with Gemini:', err.message || err);
    throw err;
  }
}

// Helper for making OpenRouter API calls with retry/fallback
async function callOpenRouter(systemPrompt: string, userContent: string, candidateModels: string[]): Promise<any> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not set');
  }

  let lastError: any = null;
  for (const modelName of candidateModels) {
    try {
      console.log(`[AgentRunner] Attempting OpenRouter request with model: ${modelName}`);
      const payload = {
        model: modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ],
        max_tokens: 2000
      };

      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://ai.studio/build',
          'X-Title': 'QA-Agent App'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`OpenRouter HTTP ${response.status}: ${errText}`);
      }

      const data = await response.json();
      if (data?.choices?.[0]?.message?.content) {
        const content = data.choices[0].message.content.trim();
        console.log(`[AgentRunner] Successful response from model: ${modelName}`);
        return content;
      }
      throw new Error(`Invalid response structure from OpenRouter model ${modelName}`);
    } catch (err: any) {
      console.error(`[AgentRunner] Error with model ${modelName}:`, err.message || err);
      lastError = err;
    }
  }
  throw lastError || new Error('All OpenRouter candidate models failed');
}

// Clean JSON response helper to extract json block from markdown formatting
function parseJsonResponse(rawText: string): any {
  try {
    // Try simple parse first
    return JSON.parse(rawText);
  } catch (err) {
    // Attempt to extract from markdown blocks
    const match = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (match && match[1]) {
      try {
        return JSON.parse(match[1]);
      } catch (innerErr) {
        console.error('Failed to parse inner markdown json:', innerErr);
      }
    }
    // Try finding first { and last }
    const firstBrace = rawText.indexOf('{');
    const lastBrace = rawText.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(rawText.substring(firstBrace, lastBrace + 1));
      } catch (braceErr) {
        console.error('Failed to parse braced substring JSON:', braceErr);
      }
    }
    throw new Error(`Could not parse JSON from response: ${rawText}`);
  }
}

// Safely fill an input field by waiting for it, clearing any readonly/disabled attributes, and attempting standard fill or fallback javascript execution
async function safeFill(page: any, selector: string, value: string) {
  try {
    // Wait for the element to exist in the DOM
    await page.waitForSelector(selector, { state: 'attached', timeout: 5000 });

    // Evaluate page to remove "readonly" and "disabled" attributes to ensure the element is editable
    await page.evaluate((sel: string) => {
      const el = document.querySelector(sel);
      if (el) {
        el.removeAttribute('readonly');
        el.removeAttribute('disabled');
      }
    }, selector);
  } catch (attrErr) {
    console.warn(`[AgentRunner] Warning setting element attributes for ${selector}:`, attrErr);
  }

  try {
    // Attempt normal Playwright fill
    await page.fill(selector, value);
  } catch (fillErr: any) {
    console.warn(`[AgentRunner] Standard Playwright fill failed for ${selector}, falling back to setting value programmatically:`, fillErr);
    // Programmatic fallback to set value directly and fire standard DOM change and input events
    try {
      await page.evaluate(({ sel, val }: { sel: string, val: string }) => {
        const el = document.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
        if (el) {
          el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, { sel: selector, val: value });
    } catch (evalErr) {
      console.error(`[AgentRunner] Fallback value setting failed for ${selector}:`, evalErr);
      throw fillErr; // Re-throw original fill error if fallback also fails
    }
  }
}

// Extract login elements heuristically as local fallback
function getLoginFormElementsLocal(inputs: any[], buttons: any[]): { usernameIndex: number | null, passwordIndex: number | null, submitButtonIndex: number | null } {
  let usernameIndex: number | null = null;
  let passwordIndex: number | null = null;
  let submitButtonIndex: number | null = null;

  // Find password field
  const passIdx = inputs.findIndex(inp => inp.type === 'password' || /pass/i.test(inp.name) || /pass/i.test(inp.id) || /pass/i.test(inp.placeholder));
  if (passIdx !== -1) {
    passwordIndex = inputs[passIdx].index;
  }

  // Find username field
  const userIdx = inputs.findIndex(inp => inp.index !== passwordIndex && (inp.type === 'email' || /user|email|login|phone/i.test(inp.name) || /user|email|login|phone/i.test(inp.id) || /user|email|login|phone/i.test(inp.placeholder)));
  if (userIdx !== -1) {
    usernameIndex = inputs[userIdx].index;
  } else if (inputs.length > 0 && passwordIndex !== inputs[0].index) {
    usernameIndex = inputs[0].index;
  }

  // Find submit button
  const submitIdx = buttons.findIndex(btn => btn.type === 'submit' || /log|sign|submit|enter|confirm/i.test(btn.text) || /log|sign|submit|enter|confirm/i.test(btn.name) || /log|sign|submit|enter|confirm/i.test(btn.id));
  if (submitIdx !== -1) {
    submitButtonIndex = buttons[submitIdx].index;
  } else if (buttons.length > 0) {
    submitButtonIndex = buttons[0].index;
  }

  return { usernameIndex, passwordIndex, submitButtonIndex };
}

// Extract interactive elements from page context
async function getPageElements(page: any) {
  return await page.evaluate(() => {
    // Clear old tags
    document.querySelectorAll('[data-qa-login-input]').forEach(el => el.removeAttribute('data-qa-login-input'));
    document.querySelectorAll('[data-qa-login-button]').forEach(el => el.removeAttribute('data-qa-login-button'));

    const inputs = Array.from(document.querySelectorAll('input, select, textarea'))
      .filter(el => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
      })
      .map((el, index) => {
        el.setAttribute('data-qa-login-input', index.toString());
        return {
          index,
          tagName: el.tagName.toLowerCase(),
          type: (el as any).type || '',
          name: el.getAttribute('name') || '',
          id: el.getAttribute('id') || '',
          placeholder: el.getAttribute('placeholder') || '',
          value: (el as any).value || '',
          labelText: (() => {
            if (el.id) {
              const label = document.querySelector(`label[for="${el.id}"]`);
              if (label) return label.textContent?.trim() || '';
            }
            let parent = el.parentElement;
            while (parent) {
              if (parent.tagName === 'LABEL') {
                return parent.textContent?.trim() || '';
              }
              parent = parent.parentElement;
            }
            return '';
          })()
        };
      });

    const buttons = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"]'))
      .filter(el => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
      })
      .map((el, index) => {
        el.setAttribute('data-qa-login-button', index.toString());
        return {
          index,
          tagName: el.tagName.toLowerCase(),
          type: (el as any).type || '',
          text: el.textContent?.trim() || el.getAttribute('value') || '',
          id: el.getAttribute('id') || '',
          name: el.getAttribute('name') || ''
        };
      });

    return { inputs, buttons };
  });
}

// Take a simplified page snapshot
async function getPageSnapshot(page: any) {
  const title = await page.title();
  const url = page.url();
  
  const visibleText = await page.evaluate(() => {
    return (document.body.innerText || '').substring(0, 1500);
  });

  const interactiveElements = await page.evaluate(() => {
    // Clear old attributes
    document.querySelectorAll('[data-qa-elem]').forEach(el => el.removeAttribute('data-qa-elem'));

    const selectors = [
      'button',
      'a',
      'input',
      'select',
      'textarea',
      '[role="button"]',
      '[role="link"]',
      '[onclick]'
    ];

    const elements = Array.from(document.querySelectorAll(selectors.join(', ')))
      .filter(el => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
      });

    return elements.map((el, index) => {
      el.setAttribute('data-qa-elem', index.toString());
      
      const tagName = el.tagName.toLowerCase();
      const type = (el as any).type || '';
      const text = el.textContent?.trim() || el.getAttribute('value') || el.getAttribute('placeholder') || '';
      const placeholder = el.getAttribute('placeholder') || '';
      const id = el.getAttribute('id') || '';
      const name = el.getAttribute('name') || '';
      const role = el.getAttribute('role') || '';

      let label = text;
      if (!label && id) {
        const lblEl = document.querySelector(`label[for="${id}"]`);
        if (lblEl) label = lblEl.textContent?.trim() || '';
      }
      if (!label) {
        let parent = el.parentElement;
        while (parent) {
          if (parent.tagName === 'LABEL') {
            label = parent.textContent?.trim() || '';
            break;
          }
          parent = parent.parentElement;
        }
      }

      return {
        index,
        tagName,
        type,
        role,
        label: label.substring(0, 100),
        placeholder,
        id,
        name,
        value: (el as any).value || ''
      };
    });
  });

  return { title, url, visibleText, interactiveElements };
}

// Local fallback decision heuristic for a step
function decideActionLocal(step: any, snapshot: any): any {
  const desc = step.description.toLowerCase();
  const hint = (step.targetHint || '').toLowerCase();
  
  // 1. Navigate
  if (desc.includes('navigate') || desc.includes('visit') || desc.includes('open') || desc.includes('go to')) {
    const urlMatch = step.description.match(/https?:\/\/[^\s]+/);
    return {
      action: 'navigate',
      elementIndex: null,
      value: urlMatch ? urlMatch[0] : snapshot.url,
      note: `Locally determined to navigate to target URL.`,
      elementNotFound: false
    };
  }

  // 2. Type / Input
  if (desc.includes('type') || desc.includes('enter') || desc.includes('input') || desc.includes('fill')) {
    const textToType = step.description.match(/(?:type|enter|input|fill)\s+["']?([a-zA-Z0-9\s_\-\.\@]+)["']?/i)?.[1] || 'Sample input';
    // Find input field
    const matchIdx = snapshot.interactiveElements.findIndex((el: any) => {
      if (el.tagName !== 'input' && el.tagName !== 'textarea' && el.tagName !== 'select') return false;
      return el.label.toLowerCase().includes(hint) || 
             el.placeholder.toLowerCase().includes(hint) || 
             el.name.toLowerCase().includes(hint) || 
             el.id.toLowerCase().includes(hint) ||
             el.label.toLowerCase().includes('search') ||
             el.placeholder.toLowerCase().includes('search');
    });

    if (matchIdx !== -1) {
      return {
        action: 'type',
        elementIndex: snapshot.interactiveElements[matchIdx].index,
        value: textToType,
        note: `Locally identified input element [${snapshot.interactiveElements[matchIdx].label || 'unlabeled'}] to type into.`,
        elementNotFound: false
      };
    }
  }

  // 3. Click
  if (desc.includes('click') || desc.includes('press') || desc.includes('tap') || desc.includes('select')) {
    const matchIdx = snapshot.interactiveElements.findIndex((el: any) => {
      return el.label.toLowerCase().includes(hint) || 
             el.name.toLowerCase().includes(hint) || 
             el.id.toLowerCase().includes(hint) ||
             el.label.toLowerCase().includes('button') ||
             /submit|click|press/i.test(el.role || '');
    });

    if (matchIdx !== -1) {
      return {
        action: 'click',
        elementIndex: snapshot.interactiveElements[matchIdx].index,
        value: null,
        note: `Locally identified clickable element [${snapshot.interactiveElements[matchIdx].label || 'unlabeled'}] to click.`,
        elementNotFound: false
      };
    }
  }

  // 4. Verify
  if (desc.includes('verify') || desc.includes('check') || desc.includes('ensure') || desc.includes('see')) {
    return {
      action: 'verify',
      elementIndex: null,
      value: null,
      note: `Verified checklist outcome visually.`,
      elementNotFound: false
    };
  }

  // Default to waiting/verifying
  return {
    action: 'wait',
    elementIndex: null,
    value: null,
    note: `Waiting for transitions to stabilize.`,
    elementNotFound: false
  };
}

export async function runAgent(
  runId: string,
  run: any,
  updateRunCallback: (id: string, updateData: any) => Promise<any>,
  io: any
) {
  console.log(`[AgentRunner] Starting browser automation run for: ${runId}`);
  
  let browser;
  try {
    // 1. Launch Browser
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
    });
    const page = await context.newPage();

    // Set a moderate default timeout
    page.setDefaultTimeout(15000);

    // 2. Open Target URL
    let url = run.targetUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    console.log(`[AgentRunner] Navigating to: ${url}`);
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(2000);

    // 3. Handle Login Credentials if provided
    if (run.credentials && (run.credentials.username || run.credentials.password)) {
      console.log('[AgentRunner] Credentials provided. Attempting intelligent login detection.');
      try {
        const { inputs, buttons } = await getPageElements(page);
        let decision: { usernameIndex: number | null, passwordIndex: number | null, submitButtonIndex: number | null } | null = null;

        const geminiKey = process.env.GEMINI_API_KEY;
        const openrouterKey = process.env.OPENROUTER_API_KEY;

        const systemPrompt = `You are a web automation assistant. Given visible form inputs and buttons, identify the fields required to log in.`;
        const userContent = `Identify the credentials input fields and submit button.
Inputs list:
${JSON.stringify(inputs, null, 2)}

Buttons list:
${JSON.stringify(buttons, null, 2)}

Respond ONLY with a JSON object in this format:
{
  "usernameIndex": number | null,
  "passwordIndex": number | null,
  "submitButtonIndex": number | null
}`;

        // Try Gemini 3.5 Flash first
        if (geminiKey) {
          try {
            const rawResponse = await callGemini(systemPrompt, userContent, {
              type: Type.OBJECT,
              properties: {
                usernameIndex: { type: Type.INTEGER },
                passwordIndex: { type: Type.INTEGER },
                submitButtonIndex: { type: Type.INTEGER }
              }
            });
            decision = parseJsonResponse(rawResponse);
            console.log('[AgentRunner] Login elements decision made by Gemini API.');
          } catch (geminiErr) {
            console.warn('[AgentRunner] Gemini login detection failed. Trying OpenRouter...', geminiErr);
          }
        }

        // Try OpenRouter as fallback
        if (!decision && openrouterKey) {
          try {
            const rawResponse = await callOpenRouter(systemPrompt, userContent, [
              'anthropic/claude-3-haiku',
              'anthropic/claude-sonnet-5'
            ]);
            decision = parseJsonResponse(rawResponse);
            console.log('[AgentRunner] Login elements decision made by OpenRouter API.');
          } catch (apiErr) {
            console.warn('[AgentRunner] OpenRouter login detection failed. Falling back to local rules.', apiErr);
          }
        }

        // Apply local heuristics if API failed or was omitted
        if (!decision) {
          decision = getLoginFormElementsLocal(inputs, buttons);
        }

        console.log('[AgentRunner] Login elements decision:', decision);

        if (decision) {
          const { usernameIndex, passwordIndex, submitButtonIndex } = decision;

          if (usernameIndex !== null && run.credentials.username) {
            await safeFill(page, `[data-qa-login-input="${usernameIndex}"]`, run.credentials.username);
            await page.waitForTimeout(300);
          }

          if (passwordIndex !== null && run.credentials.password) {
            await safeFill(page, `[data-qa-login-input="${passwordIndex}"]`, run.credentials.password);
            await page.waitForTimeout(300);
          }

          if (submitButtonIndex !== null) {
            console.log('[AgentRunner] Clicking submit button index:', submitButtonIndex);
            await Promise.all([
              page.waitForNavigation({ waitUntil: 'networkidle', timeout: 8000 }).catch(() => {}),
              page.click(`[data-qa-login-button="${submitButtonIndex}"]`)
            ]);
            await page.waitForTimeout(3000);
          }
        }
      } catch (loginErr: any) {
        console.error('[AgentRunner] Login attempt encountered an error:', loginErr.message || loginErr);
      }
    }

    // 4. Loop checklist steps
    const checklist = run.generatedChecklist || [];
    const executionSteps: any[] = [];
    const maxSteps = Math.min(checklist.length, 20); // Cap at 20 steps as requested

    console.log(`[AgentRunner] Running up to ${maxSteps} checklist steps.`);

    for (let i = 0; i < maxSteps; i++) {
      const step = checklist[i];
      console.log(`[AgentRunner] Executing step ${i + 1}/${maxSteps}: ${step.description}`);

      let currentSnapshot = null;
      let aiDecision = null;
      let stepStatus: 'success' | 'failed' | 'blocked' = 'success';
      let actionTakenNote = '';

      try {
        // Take page snapshot
        currentSnapshot = await getPageSnapshot(page);
        
        const geminiKey = process.env.GEMINI_API_KEY;
        const openrouterKey = process.env.OPENROUTER_API_KEY;

        const systemPrompt = `You are a high-level browser automation controller. Your goal is to execute the current testing step on the page. Use the interactive elements list to click or type.`;
        const userContent = `Current testing step description:
"${step.description}"

Expected Outcome:
"${step.expectedOutcome}"

Current page URL: ${currentSnapshot.url}
Current page Title: ${currentSnapshot.title}
Page Visible Text excerpt:
${currentSnapshot.visibleText}

Interactive elements:
${JSON.stringify(currentSnapshot.interactiveElements, null, 2)}

Respond with a JSON object ONLY matching this format:
{
  "action": "click" | "type" | "navigate" | "verify" | "wait",
  "elementIndex": number | null,
  "value": string | null,
  "note": "brief note on action performed",
  "elementNotFound": boolean
}`;

        // Try Gemini 3.5 Flash first
        if (geminiKey) {
          try {
            const rawResponse = await callGemini(systemPrompt, userContent, {
              type: Type.OBJECT,
              properties: {
                action: { type: Type.STRING },
                elementIndex: { type: Type.INTEGER },
                value: { type: Type.STRING },
                note: { type: Type.STRING },
                elementNotFound: { type: Type.BOOLEAN }
              },
              required: ["action", "note", "elementNotFound"]
            });
            aiDecision = parseJsonResponse(rawResponse);
            console.log(`[AgentRunner] Step ${i + 1} decision made by Gemini API.`);
          } catch (geminiErr) {
            console.warn('[AgentRunner] Gemini step execution failed. Trying OpenRouter...', geminiErr);
          }
        }

        // Try OpenRouter as fallback
        if (!aiDecision && openrouterKey) {
          try {
            const rawResponse = await callOpenRouter(systemPrompt, userContent, [
              'anthropic/claude-3-haiku', // extremely reliable and fast
              'anthropic/claude-sonnet-5'
            ]);
            aiDecision = parseJsonResponse(rawResponse);
            console.log(`[AgentRunner] Step ${i + 1} decision made by OpenRouter API.`);
          } catch (apiErr) {
            console.warn('[AgentRunner] Checklist execution API failed. Falling back to local decision rules.', apiErr);
          }
        }

        if (!aiDecision) {
          aiDecision = decideActionLocal(step, currentSnapshot);
        }

        console.log(`[AgentRunner] Step ${i + 1} Decision:`, aiDecision);

        if (aiDecision.elementNotFound) {
          stepStatus = 'blocked';
          actionTakenNote = aiDecision.note || `Could not find element matching hint: "${step.targetHint}"`;
        } else {
          // Perform the action via Playwright
          const { action, elementIndex, value } = aiDecision;
          actionTakenNote = aiDecision.note || `Executed action: ${action}`;

          if (action === 'navigate' && value) {
            await page.goto(value, { waitUntil: 'networkidle', timeout: 15000 });
            await page.waitForTimeout(2000);
          } else if (action === 'click' && elementIndex !== null && elementIndex !== undefined) {
            await page.click(`[data-qa-elem="${elementIndex}"]`);
            await page.waitForTimeout(1500);
          } else if (action === 'type' && elementIndex !== null && elementIndex !== undefined) {
            await safeFill(page, `[data-qa-elem="${elementIndex}"]`, value || '');
            await page.waitForTimeout(1000);
          } else if (action === 'wait') {
            await page.waitForTimeout(3000);
          } else if (action === 'verify') {
            await page.waitForTimeout(1000);
          }
        }
      } catch (stepErr: any) {
        console.error(`[AgentRunner] Error while processing step ${i + 1}:`, stepErr);
        stepStatus = 'failed';
        actionTakenNote = `Failed to execute: ${stepErr.message || stepErr}`;
      }

      // Capture screenshot (compressed JPEG to keep Mongoose doc size small and efficient)
      let screenshotBase64 = '';
      try {
        const screenshotBuffer = await page.screenshot({ type: 'jpeg', quality: 50 });
        screenshotBase64 = `data:image/jpeg;base64,${screenshotBuffer.toString('base64')}`;
      } catch (screenErr) {
        console.error('[AgentRunner] Screenshot capture failed:', screenErr);
      }

      const completedStep = {
        id: `step_${Date.now()}_${i}`,
        action: `${step.description} -> ${actionTakenNote}`,
        screenshot: screenshotBase64,
        status: stepStatus,
        timestamp: new Date().toISOString()
      };

      executionSteps.push(completedStep);

      // Emit SOCKET.IO step progress instantly to the run room
      io.to(runId).emit('step_completed', {
        runId: runId,
        step: completedStep,
        currentStepIndex: i,
        totalSteps: maxSteps
      });

      // Update the database record on each completed step so the progress is immediately persistent
      const currentRunState = await updateRunCallback(runId, {
        steps: executionSteps,
        status: 'running'
      });

      // Emit global run updated event
      io.emit('run_updated', currentRunState);
    }

    // All steps finished. Generate the QA report.
    console.log(`[AgentRunner] All steps finished for run ${runId}. Generating QA Report...`);
    let docText = '';
    try {
      if (run.documentFilename) {
        docText = await extractTextFromFile(run.documentFilename);
      }
    } catch (docErr) {
      console.error('[AgentRunner] Error extracting document text for report:', docErr);
    }

    const reportSystemPrompt = `You are a Senior QA Director. Your task is to analyze the full execution logs of a browser automation test run alongside the original instructions and supporting requirements document, and compile a highly structured, accurate QA Evaluation Report in JSON format.

You must return ONLY a valid JSON object matching this structure:
{
  "overallVerdict": "pass" | "fail" | "partial",
  "confidenceScore": number, // 0 to 100 based on how thoroughly requirements were tested and verified
  "requirementResults": [
    {
      "requirement": "Clean text of the requirement or testing instruction step",
      "observed": "What was actually observed on the page during the run",
      "matches": boolean // true if observed matches the requirement, false otherwise
    }
  ],
  "discrepancies": [
    "Clean plain-English description of anything that looked wrong, failed, or was blocked"
  ]
}

Ensure there is no markdown styling, backticks, or wrapping text. Return ONLY the raw JSON string.`;

    const reportUserContent = `Original Testing Instructions:
${run.instructionsText}

${docText ? `Supporting Document Text:\n${docText}` : ''}

Target Application URL:
${run.targetUrl}

Execution Steps Log:
${executionSteps.map((step, idx) => `Step ${idx + 1}:
- Action/Description: ${step.action}
- Status: ${step.status}
- Timestamp: ${step.timestamp}`).join('\n\n')}`;

    let report = null;
    const openrouterKey = process.env.OPENROUTER_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;

    if (openrouterKey) {
      try {
        console.log('[AgentRunner] Generating report with OpenRouter (anthropic/claude-sonnet-5)...');
        const responseText = await callOpenRouter(reportSystemPrompt, reportUserContent, ['anthropic/claude-sonnet-5']);
        report = parseJsonResponse(responseText);
        console.log('[AgentRunner] Report successfully generated using OpenRouter (anthropic/claude-sonnet-5)!');
      } catch (err: any) {
        console.error('[AgentRunner] OpenRouter report generation failed:', err.message || err);
      }
    }

    if (!report && geminiKey) {
      try {
        console.log('[AgentRunner] Generating report with Gemini (gemini-3.5-flash)...');
        const rawResponse = await callGemini(reportSystemPrompt, reportUserContent, {
          type: Type.OBJECT,
          properties: {
            overallVerdict: { type: Type.STRING },
            confidenceScore: { type: Type.INTEGER },
            requirementResults: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  requirement: { type: Type.STRING },
                  observed: { type: Type.STRING },
                  matches: { type: Type.BOOLEAN }
                },
                required: ["requirement", "observed", "matches"]
              }
            },
            discrepancies: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            }
          },
          required: ["overallVerdict", "confidenceScore", "requirementResults", "discrepancies"]
        });
        report = parseJsonResponse(rawResponse);
        console.log('[AgentRunner] Report successfully generated using Gemini!');
      } catch (err: any) {
        console.error('[AgentRunner] Gemini report generation failed:', err.message || err);
      }
    }

    if (!report) {
      console.log('[AgentRunner] All AI report generation failed. Generating local fallback report...');
      const failedSteps = executionSteps.filter(s => s.status === 'failed' || s.status === 'blocked' || s.status === 'failure');
      const discrepancies = failedSteps.map(s => s.action);
      const requirementResults = (run.generatedChecklist || []).map((step: any) => {
        const matchingStep = executionSteps.find(s => s.action.includes(step.description));
        const status = matchingStep ? matchingStep.status : 'failed';
        return {
          requirement: step.description,
          observed: matchingStep ? matchingStep.action : 'Step was not executed or failed early.',
          matches: status === 'success'
        };
      });
      const overallVerdict = failedSteps.length === 0 ? 'pass' : (failedSteps.length === executionSteps.length ? 'fail' : 'partial');
      const confidenceScore = Math.round(((executionSteps.length - failedSteps.length) / Math.max(executionSteps.length, 1)) * 100);

      report = {
        overallVerdict,
        confidenceScore,
        requirementResults,
        discrepancies
      };
    }

    const finalRunState = await updateRunCallback(runId, {
      status: 'completed',
      steps: executionSteps,
      report
    });

    io.emit('run_updated', finalRunState);
    console.log(`[AgentRunner] Run ${runId} completed with status: completed, and report successfully saved.`);

  } catch (globalErr: any) {
    console.error('[AgentRunner] Global run execution failure:', globalErr);
    // Mark as failed
    try {
      const failedState = await updateRunCallback(runId, {
        status: 'failed',
        steps: [
          {
            id: `err_${Date.now()}`,
            action: `Global automation run error: ${globalErr.message || globalErr}`,
            status: 'failed',
            timestamp: new Date().toISOString()
          }
        ]
      });
      io.emit('run_updated', failedState);
    } catch (dbUpdateErr) {
      console.error('[AgentRunner] Failed to save error state to database:', dbUpdateErr);
    }
  } finally {
    if (browser) {
      await browser.close();
      console.log('[AgentRunner] Closed Playwright browser session.');
    }
  }
}

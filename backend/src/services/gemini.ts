import { GoogleGenAI } from "@google/genai";
import {
  ApiError,
  type ChatRequest,
  type FlashcardRequest,
  type MindMapNode,
  type MindMapRequest,
  type QuizQuestion,
  type QuizRequest,
  type StudyAi,
  type SummaryOptions,
} from "../types.ts";
import { parseGeneratedCards, parseGeneratedMindMap, parseGeneratedQuiz } from "../validation.ts";

type GeminiClient = Pick<GoogleGenAI, "models">;
type GeminiClientFactory = (apiKey: string) => GeminiClient;
type ContentTurn = { role: "user" | "model"; parts: Array<{ text: string }> };

function parseModelJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const jsonMatch = trimmed.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        // Continue to error throw below
      }
    }
    throw new ApiError(502, "GEMINI_EMPTY_RESPONSE", "Gemini returned a response that was not valid JSON.");
  }
}

export class GeminiStudyAi implements StudyAi {
  private readonly apiKey: string | undefined;
  private readonly createClient: GeminiClientFactory;

  constructor(
    apiKey = process.env.GEMINI_API_KEY,
    createClient: GeminiClientFactory = (key) =>
      new GoogleGenAI({
        apiKey: key,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      }),
  ) {
    this.apiKey = apiKey;
    this.createClient = createClient;
  }

  private requireKey(): string {
    const key = (this.apiKey ?? process.env.GEMINI_API_KEY)?.trim();
    if (!key || key === "YOUR_GEMINI_API_KEY" || key === "MY_GEMINI_API_KEY") {
      throw new ApiError(503, "GEMINI_NOT_CONFIGURED", "AI features are unavailable until GEMINI_API_KEY is configured on the server.");
    }
    return key;
  }

  private async generateText(
    contents: string | ContentTurn[],
    options?: { responseMimeType?: string; systemInstruction?: string },
  ): Promise<string> {
    const key = this.requireKey();
    const client = this.createClient(key);
    const envModel = process.env.GEMINI_MODEL?.trim();
    const candidateModels = Array.from(
      new Set(
        [
          envModel,
          "gemini-2.5-flash",
          "gemini-2.0-flash",
        ].filter(Boolean) as string[],
      ),
    );
    let lastError: unknown;

    for (const model of candidateModels) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error(`Model ${model} timed out`)), 18_000);
      try {
        const config: Record<string, unknown> = {
          abortSignal: controller.signal,
        };
        if (options?.responseMimeType) {
          config.responseMimeType = options.responseMimeType;
        }
        if (options?.systemInstruction) {
          config.systemInstruction = options.systemInstruction;
        }
        const response = await client.models.generateContent({
          model,
          contents,
          config,
        });
        const text = response.text?.trim();
        if (text) {
          return text;
        }
        const finishReason = response.candidates?.[0]?.finishReason;
        lastError = new ApiError(
          502,
          "GEMINI_EMPTY_RESPONSE",
          finishReason
            ? `AI response was empty (${finishReason}). Please rephrase your question and try again.`
            : "AI returned an empty response. Please try again.",
        );
      } catch (error) {
        lastError = error;
        const errStatus =
          (error as { status?: unknown; statusCode?: unknown })?.status ??
          (error as { statusCode?: unknown })?.statusCode;
        const errMsg = error instanceof Error ? error.message : String(error || "");
        console.warn(`Gemini generation with ${model} failed (status=${errStatus ?? "unknown"}): ${errMsg}`, error);
      } finally {
        clearTimeout(timer);
      }
    }

    if (lastError instanceof ApiError) throw lastError;
    const rawMsg = lastError instanceof Error ? lastError.message : String(lastError || "");
    const status =
      (lastError as { status?: unknown; statusCode?: unknown })?.status ??
      (lastError as { statusCode?: unknown })?.statusCode;
    console.error(`All Gemini model attempts failed (status=${status ?? "unknown"}): ${rawMsg}`, lastError);
    if (/API_KEY_INVALID/i.test(rawMsg) || status === 401 || /\b401\b/.test(rawMsg)) {
      throw new ApiError(503, "GEMINI_NOT_CONFIGURED", "Gemini API key is missing or invalid on the server. Check Settings > Secrets.");
    }
    if (/PERMISSION_DENIED/i.test(rawMsg) || status === 403 || /\b403\b/.test(rawMsg)) {
      throw new ApiError(
        502,
        "GEMINI_PERMISSION_DENIED",
        rawMsg ? `Gemini API permission denied: ${rawMsg}` : "Gemini API permission denied (403).",
      );
    }
    if (/RESOURCE_EXHAUSTED|429|quota/i.test(rawMsg) || status === 429) {
      throw new ApiError(429, "RATE_LIMITED", "AI quota temporarily reached. Please wait a moment and try again.");
    }
    throw new ApiError(502, "GEMINI_PROVIDER_ERROR", "The AI provider could not complete your request right now. Please try again.");
  }

  async summarize(text: string, options?: SummaryOptions): Promise<string> {
    const lengthDirective =
      options?.length === "short"
        ? "Length: Ultra-concise study summary focusing strictly on core definitions and bottom-line takeaways."
        : options?.length === "comprehensive"
        ? "Length: In-depth comprehensive academic study guide exploring deep mechanisms, contextual nuance, and thorough explanations."
        : "Length: Balanced standard study summary covering key concepts, definitions, and main takeaways.";

    const styleDirective =
      options?.style === "bulleted"
        ? "Format: Structured high-yield bullet points with bold highlights for key terms and concepts."
        : options?.style === "cheatsheet"
        ? "Format: Rapid-recall exam cheatsheet with concise formulas, memory cues, and core definitions."
        : "Format: Detailed sections with clear headings, conceptual explanations, and revision takeaways.";

    const difficultyDirective =
      options?.difficulty === "beginner"
        ? "Audience: Introductory learner level using clear analogies and intuitive, accessible explanations."
        : options?.difficulty === "advanced"
        ? "Audience: Advanced undergraduate or research examination level using precise academic terminology."
        : "Audience: College undergraduate study level.";

    const focusDirective =
      options?.focus === "cornell"
        ? "Structure: Use the Cornell Notes method with a 'Cue Questions' section, a 'Detailed Notes' section, and a 'Bottom-Line Summary' section."
        : options?.focus === "qa"
        ? "Structure: Format as a Question & Answer study guide pairing high-yield questions with concise, accurate answers."
        : options?.focus === "terms"
        ? "Structure: Focus on Key Terms, Definitions, and Core Concepts with clear examples."
        : options?.focus === "steps"
        ? "Structure: Break down processes and mechanisms into numbered step-by-step workflows."
        : "";

    const languageDirective =
      options?.language === "simple"
        ? "Tone: Clear, everyday plain English avoiding unnecessary jargon."
        : options?.language === "academic"
        ? "Tone: Formal academic prose suitable for university exams and research."
        : "";

    const questionsDirective = options?.includeQuestions
      ? "Include a 'Self-Check Practice Questions' section with 3 short review questions at the end."
      : "";

    const systemInstruction = `You are CogniStudy AI Tutor, an expert academic study assistant.
${lengthDirective}
${styleDirective}
${difficultyDirective}
${focusDirective}
${languageDirective}
${questionsDirective}
Return clean, readable text with markdown formatting (headings, bullet points, bold highlights) for optimal study clarity.`;

    return this.generateText(`Summarize the following study material:\n\n${text}`, { systemInstruction });
  }

  async generateFlashcards(request: FlashcardRequest): Promise<Array<{ question: string; answer: string }>> {
    const source = request.sourceText?.trim()
      ? `Use this source material:\n${request.sourceText}`
      : "Use accurate academic knowledge for the topic.";
    const text = await this.generateText(
      `Create exactly ${request.count} ${request.difficulty} study flashcards about "${request.topic}". ${source}
Return JSON only in this shape: {"cards":[{"question":"...","answer":"..."}]}
Do not wrap the JSON in markdown code blocks.`,
      { responseMimeType: "application/json" },
    );
    const payload = parseModelJson(text);
    const cards = payload && typeof payload === "object" && "cards" in payload
      ? (payload as { cards: unknown }).cards
      : payload;
    return parseGeneratedCards(cards, request.count);
  }

  async chat(request: ChatRequest): Promise<string> {
    const contextPart = request.context?.trim()
      ? `\n\n[OPTIONAL PAGE STUDY CONTEXT]:\n${request.context.trim()}\n(Only reference this page context when the user's message asks about their current notes/topic, such as "summarize this", "explain these notes", or "quiz me on this". Ignore it completely for greetings or unrelated questions.)`
      : "";

    const systemInstruction = `You are CogniStudy AI, a friendly, smart, and conversational AI assistant and study tutor.
Follow these rules strictly:
1. Natural Greetings & Small Talk: When the user greets you (e.g., "hi", "hii", "hello", "hey", "how are you", "kaise ho") or chats casually, reply warmly and naturally in 1–2 short sentences like a helpful assistant (for example: "Hi! How can I help you today?"). Never output a study template on a greeting.
2. Specific, Unique Answers: Answer whatever exact question the user asks—whether science, math, programming, history, exam prep, definitions, or general knowledge—clearly, accurately, and directly tailored to their message.
3. Language Match: Respond naturally in the same language/style the user writes in (English, Hindi, or Hinglish).${contextPart}`;

    const turns: ContentTurn[] = [];
    if (request.history?.length) {
      for (const msg of request.history) {
        const role: "user" | "model" = msg.role === "user" ? "user" : "model";
        const content = msg.content.trim();
        if (!content) continue;
        const prev = turns[turns.length - 1];
        if (prev && prev.role === role) {
          prev.parts[0].text += `\n${content}`;
        } else {
          turns.push({ role, parts: [{ text: content }] });
        }
      }
    }

    const latestText = request.message.trim();
    const lastTurn = turns[turns.length - 1];
    if (lastTurn && lastTurn.role === "user") {
      lastTurn.parts[0].text += `\n${latestText}`;
    } else {
      turns.push({ role: "user", parts: [{ text: latestText }] });
    }

    if (turns[0]?.role === "model") {
      turns.shift();
    }

    return this.generateText(turns, { systemInstruction });
  }

  async generateQuiz(request: QuizRequest): Promise<QuizQuestion[]> {
    const source = request.sourceText?.trim()
      ? `Use this source material:\n${request.sourceText}`
      : "Use accurate academic knowledge for the topic.";
    const text = await this.generateText(
      `Create exactly ${request.count} multiple-choice test questions about "${request.topic}" at ${request.difficulty || "medium"} difficulty level. ${source}
Each question must have exactly 4 choices in "options", "correct" index (0, 1, 2, or 3), and an "explanation".
Return JSON only in this shape: {"questions":[{"question":"...","options":["...","...","...","..."],"correct":0,"explanation":"..."}]}
Do not wrap the JSON in markdown code blocks.`,
      { responseMimeType: "application/json" },
    );
    const payload = parseModelJson(text);
    const questions = payload && typeof payload === "object" && "questions" in payload
      ? (payload as { questions: unknown }).questions
      : payload;
    return parseGeneratedQuiz(questions, request.count);
  }

  async transformText(text: string, action: string): Promise<string> {
    let directive = "Summarize the key ideas clearly.";
    if (action === "shorten") {
      directive = "Condense this text into an ultra-concise study overview focusing strictly on core definitions and bottom-line takeaways.";
    } else if (action === "expand") {
      directive = "Deepen this text by elaborating on underlying mechanisms, practical context, and academic details.";
    } else if (action === "simplify" || action === "eli5") {
      directive = "Explain this text using simple language, clear analogies, and intuitive breakdown (ELI5 style).";
    } else if (action === "bullets" || action === "bullet-points") {
      directive = "Format this material into clean, high-yield bullet points with bold highlights for key terms.";
    } else if (action === "rephrase") {
      directive = "Rephrase this content in polished, rigorous academic language suitable for exam revision.";
    } else if (action === "key-takeaways") {
      directive = "Extract the most critical exam takeaways, definitions, and key points in concise bullet points.";
    } else if (action === "key-terms") {
      directive = "Extract all key terms and technical vocabulary from the text, each followed by a clear, concise definition.";
    } else if (action === "cornell-cues") {
      directive = "Convert these notes into Cornell-style Cue Questions paired with brief recall answers.";
    } else if (action === "checklist") {
      directive = "Convert these notes into an actionable study revision checklist with clear milestones.";
    }

    return this.generateText(`${directive}\n\n[SOURCE NOTES]:\n${text}`);
  }

  async generateMindMap(request: MindMapRequest): Promise<MindMapNode> {
    const topicInstruction = request.topic?.trim() ? `Topic: "${request.topic.trim()}"` : "";
    const sourceInstruction = request.text?.trim() ? `Source Material / Notes:\n${request.text.trim()}` : "";
    const depthInstruction = `Target depth: ${request.depth || 3} levels (Root -> Major Branches -> Subtopics -> Key Concepts/Details).`;

    const text = await this.generateText(
      `You are an expert academic concept map and mind map generator.
Analyze the following study material or topic and synthesize a clean, logical, hierarchical mind map tree.
${topicInstruction}
${sourceInstruction}
${depthInstruction}

Requirements:
1. Root node "title" must be concise and represent the central concept.
2. Root should have 4 to 8 primary branches in "children" representing major categories, phases, or themes.
3. Each primary branch should have 2 to 5 sub-branches in "children" containing high-yield subtopics or definitions.
4. Leaf nodes should contain brief key terms, formulas, examples, or takeaways (under 8 words each).
5. Output pure JSON ONLY matching this structure:
{
  "title": "Central Topic",
  "notes": "Short overview summary of this subject",
  "children": [
    {
      "title": "Major Theme 1",
      "children": [
        {
          "title": "Subtopic A",
          "children": [
            { "title": "Detail 1", "children": [] }
          ]
        }
      ]
    }
  ]
}
Do not wrap in markdown backticks or explanations. Return JSON only.`,
      { responseMimeType: "application/json" },
    );
    const payload = parseModelJson(text);
    return parseGeneratedMindMap(payload);
  }
}

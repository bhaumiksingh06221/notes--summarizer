import type { Express, RequestHandler } from "express";
import type { StudyAi } from "../types.ts";
import { GeminiStudyAi } from "../services/gemini.ts";
import { parseChatRequest, parseFlashcardRequest, parseMindMapRequest, parseQuizRequest, parseSummaryRequest, parseTransformRequest } from "../validation.ts";

export function registerAiRoutes(app: Express, ai: StudyAi, requireAuth: RequestHandler, optionalAuth?: RequestHandler): void {
  const chatAuth = optionalAuth || ((_req: any, _res: any, next: any) => next());
  const openAiAuth = optionalAuth || ((_req: any, _res: any, next: any) => next());

  const resolveAi = (request: any): StudyAi => {
    const customKey = typeof request.headers?.["x-gemini-api-key"] === "string"
      ? request.headers["x-gemini-api-key"].trim()
      : "";
    if (customKey) {
      return new GeminiStudyAi(customKey);
    }
    return ai;
  };

  const handleSummary = async (request: any, response: any, next: any) => {
    try {
      const { text, length, difficulty, style, focus, includeQuestions, language } = parseSummaryRequest(request.body);
      response.json({
        summary: await resolveAi(request).summarize(text, { length, difficulty, style, focus, includeQuestions, language }),
      });
    } catch (error) {
      next(error);
    }
  };

  app.post("/api/summarize", openAiAuth, handleSummary);
  app.post("/api/ai/summarize", openAiAuth, handleSummary);

  const handleFlashcards = async (request: any, response: any, next: any) => {
    try {
      response.json({ cards: await resolveAi(request).generateFlashcards(parseFlashcardRequest(request.body)) });
    } catch (error) {
      next(error);
    }
  };

  app.post("/api/flashcards/generate", openAiAuth, handleFlashcards);
  app.post("/api/ai/flashcards", openAiAuth, handleFlashcards);

  const handleQuiz = async (request: any, response: any, next: any) => {
    try {
      const input = parseQuizRequest(request.body);
      const questions = await resolveAi(request).generateQuiz(input);
      response.json({ questions });
    } catch (error) {
      next(error);
    }
  };

  app.post("/api/quiz/generate", openAiAuth, handleQuiz);
  app.post("/api/ai/quiz", openAiAuth, handleQuiz);

  const handleMindMap = async (request: any, response: any, next: any) => {
    try {
      const input = parseMindMapRequest(request.body);
      const mindmap = await resolveAi(request).generateMindMap(input);
      response.json({ mindmap });
    } catch (error) {
      next(error);
    }
  };

  app.post("/api/mindmap", openAiAuth, handleMindMap);
  app.post("/api/mindmap/generate", openAiAuth, handleMindMap);
  app.post("/api/ai/mindmap", openAiAuth, handleMindMap);

  app.post("/api/ai/chat", chatAuth, async (request, response, next) => {
    try {
      const input = parseChatRequest(request.body);
      const reply = await resolveAi(request).chat(input);
      response.json({ reply });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/ai/transform", openAiAuth, async (request, response, next) => {
    try {
      const { text, action } = parseTransformRequest(request.body);
      const transformed = await resolveAi(request).transformText(text, action);
      response.json({ transformed });
    } catch (error) {
      next(error);
    }
  });
}

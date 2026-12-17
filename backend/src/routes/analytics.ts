import type { Express, RequestHandler } from "express";
import type { Repository } from "../repository/repository.ts";
import { studentIdOf } from "../services/auth.ts";

export function registerAnalyticsRoutes(app: Express, repository: Repository, requireAuth: RequestHandler): void {
  app.get("/api/analytics", requireAuth, async (request, response, next) => {
    try {
      const studentId = studentIdOf(request);
      const [items, activities, pomodoro, tasks] = await Promise.all([
        repository.listItems(studentId),
        repository.listActivities(studentId),
        repository.getPomodoroStats(studentId),
        repository.listPlannerTasks(studentId),
      ]);

      const notesCount = items.filter((item) => item.type === "note").length;
      const flashcardsCount = items.filter((item) => item.type === "flashcards").length;
      const quizzesCount = items.filter((item) => item.type === "quiz").length;
      const mindmapsCount = items.filter((item) => item.type === "mindmap").length;
      const favoritesCount = items.filter((item) => item.isFavorite).length;
      const masteryProgress = items.length > 0
        ? Math.round(items.reduce((sum, item) => sum + (Number(item.progress) || 0), 0) / items.length)
        : 0;

      response.json({
        masteryProgress,
        totalItems: items.length,
        favoritesCount,
        focusMinutes: pomodoro.minutes,
        focusSessions: pomodoro.sessions,
        breakdown: {
          notes: notesCount,
          flashcards: flashcardsCount,
          quizzes: quizzesCount,
          mindmaps: mindmapsCount,
        },
        plannerStats: {
          totalTasks: tasks.length,
          completedTasks: tasks.filter((task) => task.done).length,
        },
        recentActivities: activities.slice(0, 8),
      });
    } catch (error) {
      next(error);
    }
  });
}

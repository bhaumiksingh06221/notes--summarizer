import type { Express, RequestHandler } from "express";
import { ApiError } from "../types.ts";
import type { Repository } from "../repository/repository.ts";
import { studentIdOf } from "../services/auth.ts";

export function registerPlannerRoutes(app: Express, repository: Repository, requireAuth: RequestHandler): void {
  app.get("/api/planner", requireAuth, async (request, response, next) => {
    try {
      const studentId = studentIdOf(request);
      const [tasks, pomodoro] = await Promise.all([
        repository.listPlannerTasks(studentId),
        repository.getPomodoroStats(studentId),
      ]);
      response.json({ tasks, pomodoro });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/planner/tasks", requireAuth, async (request, response, next) => {
    try {
      const studentId = studentIdOf(request);
      const title = typeof request.body?.title === "string" ? request.body.title.trim() : "";
      if (!title || title.length > 200) {
        throw new ApiError(400, "INVALID_TASK", "Task title must be between 1 and 200 characters.");
      }

      const tagValue = request.body?.tag;
      if (tagValue !== undefined && typeof tagValue !== "string") {
        throw new ApiError(400, "INVALID_TASK", "Task tag must be text.");
      }
      const tag = typeof tagValue === "string" && tagValue.trim() ? tagValue.trim().slice(0, 40) : "Notes";

      const idValue = request.body?.id;
      if (idValue !== undefined && (
        typeof idValue !== "string" ||
        !/^[A-Za-z0-9_-]{1,80}$/.test(idValue.trim())
      )) {
        throw new ApiError(400, "INVALID_TASK", "Task id must contain 1 to 80 letters, numbers, underscores, or hyphens.");
      }
      const id = typeof idValue === "string" ? idValue.trim() : `task_${Date.now()}`;

      if (request.body?.done !== undefined && typeof request.body.done !== "boolean") {
        throw new ApiError(400, "INVALID_TASK", "Task done must be a boolean.");
      }
      const task = await repository.createPlannerTask(studentId, {
        id,
        title,
        tag,
        done: request.body?.done ?? false,
        createdAt: Date.now(),
      });
      response.status(201).json({ task });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/planner/tasks/:id", requireAuth, async (request, response, next) => {
    try {
      const studentId = studentIdOf(request);
      const changes: { title?: string; tag?: string; done?: boolean } = {};
      if (request.body?.title !== undefined) {
        if (typeof request.body.title !== "string") {
          throw new ApiError(400, "INVALID_TASK", "Task title must be text.");
        }
        const title = request.body.title.trim();
        if (!title || title.length > 200) {
          throw new ApiError(400, "INVALID_TASK", "Task title must be between 1 and 200 characters.");
        }
        changes.title = title;
      }
      if (request.body?.tag !== undefined) {
        if (typeof request.body.tag !== "string" || !request.body.tag.trim()) {
          throw new ApiError(400, "INVALID_TASK", "Task tag must be non-empty text.");
        }
        changes.tag = request.body.tag.trim().slice(0, 40);
      }
      if (request.body?.done !== undefined) {
        if (typeof request.body.done !== "boolean") {
          throw new ApiError(400, "INVALID_TASK", "Task done must be a boolean.");
        }
        changes.done = request.body.done;
      }
      if (Object.keys(changes).length === 0) {
        throw new ApiError(400, "INVALID_TASK", "At least one task field must be provided.");
      }

      const updated = await repository.updatePlannerTask(studentId, request.params.id, changes);
      if (!updated) throw new ApiError(404, "TASK_NOT_FOUND", "Planner task was not found.");
      response.json({ task: updated });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/planner/tasks/:id", requireAuth, async (request, response, next) => {
    try {
      const deleted = await repository.deletePlannerTask(studentIdOf(request), request.params.id);
      if (!deleted) throw new ApiError(404, "TASK_NOT_FOUND", "Planner task was not found.");
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/planner/pomodoro", requireAuth, async (request, response, next) => {
    try {
      const rawMinutes = Number(request.body?.minutes ?? 25);
      if (!Number.isFinite(rawMinutes) || rawMinutes < 1 || rawMinutes > 180) {
        throw new ApiError(400, "INVALID_MINUTES", "minutes must be between 1 and 180.");
      }
      const pomodoro = await repository.recordPomodoroSession(studentIdOf(request), rawMinutes);
      response.json({ pomodoro });
    } catch (error) {
      next(error);
    }
  });
}

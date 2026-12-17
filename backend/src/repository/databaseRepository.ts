import { randomBytes } from "node:crypto";
import type {
  Activity,
  Notification,
  PlannerTask,
  PomodoroStats,
  Profile,
  PublicStudent,
  StoredStudent,
  StudyItem,
} from "../types.ts";
import type { Repository } from "./repository.ts";

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

function copy<T>(value: T): T {
  return structuredClone(value);
}

function publicStudent(student: StoredStudent): PublicStudent {
  return { id: student.id, profile: copy(student.profile) };
}

export class InMemoryRepository implements Repository {
  private studentsById = new Map<string, StoredStudent>();
  private studentsByEmail = new Map<string, string>();
  private sessions = new Map<string, { studentId: string; expiresAt: number }>();
  private items = new Map<string, Map<string, StudyItem>>();
  private activities = new Map<string, Activity[]>();
  private notifications = new Map<string, Notification[]>();
  private plannerTasks = new Map<string, PlannerTask[]>();
  private pomodoroStats = new Map<string, PomodoroStats>();

  constructor() {}


  createStudent(email: string, passwordHash: string, profile: Profile): PublicStudent {
    const id = `student-${randomBytes(8).toString("hex")}`;
    const student: StoredStudent = { id, email, passwordHash, profile: copy(profile) };
    this.studentsById.set(id, student);
    this.studentsByEmail.set(email, id);
    this.items.set(id, new Map());
    this.activities.set(id, []);
    this.notifications.set(id, [{
      id: `notif-${id}`,
      title: "Welcome",
      message: `Hi ${profile.name}. Your student account is ready. Summaries and flashcards stay on your account.`,
      time: "Just now",
      read: false,
    }]);
    return publicStudent(student);
  }

  findStudentByEmail(email: string): StoredStudent | undefined {
    const id = this.studentsByEmail.get(email);
    const student = id ? this.studentsById.get(id) : undefined;
    return student && copy(student);
  }

  getStudent(id: string): PublicStudent | undefined {
    const student = this.studentsById.get(id);
    return student && publicStudent(student);
  }

  createSession(studentId: string): string {
    const token = randomBytes(32).toString("hex");
    this.sessions.set(token, { studentId, expiresAt: Date.now() + SESSION_MS });
    return token;
  }

  getStudentIdForSession(token: string): string | undefined {

    const session = this.sessions.get(token);
    if (!session) return undefined;
    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(token);
      return undefined;
    }
    return session.studentId;
  }

  deleteSession(token: string): boolean {
    return this.sessions.delete(token);
  }

  listItems(studentId: string, filter = "all"): StudyItem[] {
    const items = [...(this.items.get(studentId)?.values() ?? [])].reverse();
    return copy(filter === "favorites" ? items.filter((item) => item.isFavorite)
      : filter === "all" ? items : items.filter((item) => item.type === filter));
  }

  getItem(studentId: string, id: string): StudyItem | undefined {
    const item = this.items.get(studentId)?.get(id);
    return item && copy(item);
  }

  createItem(studentId: string, item: StudyItem): StudyItem {
    const bucket = this.items.get(studentId) ?? new Map<string, StudyItem>();
    bucket.set(item.id, copy(item));
    this.items.set(studentId, bucket);
    return copy(item);
  }

  updateItem(studentId: string, id: string, changes: Partial<StudyItem>): StudyItem | undefined {
    const bucket = this.items.get(studentId);
    const existing = bucket?.get(id);
    if (!bucket || !existing) return undefined;
    const updated = { ...existing, ...copy(changes), id };
    bucket.set(id, updated);
    return copy(updated);
  }

  deleteItem(studentId: string, id: string): boolean {
    return this.items.get(studentId)?.delete(id) ?? false;
  }

  getProfile(studentId: string): Profile | undefined {
    const student = this.studentsById.get(studentId);
    return student && copy(student.profile);
  }

  updateProfile(studentId: string, profile: Profile): Profile | undefined {
    const student = this.studentsById.get(studentId);
    if (!student) return undefined;
    if (student.email !== profile.email) {
      this.studentsByEmail.delete(student.email);
      this.studentsByEmail.set(profile.email, studentId);
      student.email = profile.email;
    }
    student.profile = copy(profile);
    return copy(student.profile);
  }

  isEmailTaken(email: string, exceptStudentId?: string): boolean {
    const ownerId = this.studentsByEmail.get(email);
    return Boolean(ownerId && ownerId !== exceptStudentId);
  }

  listActivities(studentId: string): Activity[] {
    return copy(this.activities.get(studentId) ?? []);
  }

  addActivity(studentId: string, activity: Activity): Activity {
    const list = this.activities.get(studentId) ?? [];
    list.unshift(copy(activity));
    this.activities.set(studentId, list.slice(0, 50));
    return copy(activity);
  }

  deleteActivity(studentId: string, id: string): boolean {
    const list = this.activities.get(studentId) ?? [];
    const next = list.filter((activity) => activity.id !== id);
    this.activities.set(studentId, next);
    return next.length !== list.length;
  }

  listNotifications(studentId: string): Notification[] {
    return copy(this.notifications.get(studentId) ?? []);
  }

  markNotificationsRead(studentId: string): Notification[] {
    const next = (this.notifications.get(studentId) ?? []).map((notification) => ({ ...notification, read: true }));
    this.notifications.set(studentId, next);
    return this.listNotifications(studentId);
  }

  listPlannerTasks(studentId: string): PlannerTask[] {
    return copy(this.plannerTasks.get(studentId) ?? []);
  }

  createPlannerTask(studentId: string, task: PlannerTask): PlannerTask {
    const list = this.plannerTasks.get(studentId) ?? [];
    const created: PlannerTask = { ...copy(task), createdAt: task.createdAt ?? Date.now() };
    const existingIndex = list.findIndex((entry) => entry.id === task.id);
    if (existingIndex === -1) list.unshift(created);
    else list[existingIndex] = created;
    this.plannerTasks.set(studentId, list);
    return copy(created);
  }

  updatePlannerTask(studentId: string, id: string, changes: Partial<PlannerTask>): PlannerTask | undefined {
    const list = this.plannerTasks.get(studentId) ?? [];
    const index = list.findIndex((task) => task.id === id);
    if (index === -1) return undefined;
    const updated = { ...list[index], ...copy(changes), id };
    list[index] = updated;
    this.plannerTasks.set(studentId, list);
    return copy(updated);
  }

  deletePlannerTask(studentId: string, id: string): boolean {
    const list = this.plannerTasks.get(studentId) ?? [];
    const next = list.filter((task) => task.id !== id);
    this.plannerTasks.set(studentId, next);
    return next.length !== list.length;
  }

  getPomodoroStats(studentId: string): PomodoroStats {
    return copy(this.pomodoroStats.get(studentId) ?? { sessions: 0, minutes: 0 });
  }

  recordPomodoroSession(studentId: string, minutes: number): PomodoroStats {
    const current = this.pomodoroStats.get(studentId) ?? { sessions: 0, minutes: 0 };
    const next: PomodoroStats = {
      sessions: current.sessions + 1,
      minutes: current.minutes + Math.max(1, Math.round(minutes)),
    };
    this.pomodoroStats.set(studentId, next);
    return copy(next);
  }
}

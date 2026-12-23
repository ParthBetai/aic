import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { NextRequest, NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { z } from "zod";
import type { AppLocale } from "@/config/app";
import { assertSameOrigin, jsonNoStore } from "@/features/auth/cookies";
import { getCurrentSessionUser } from "@/features/auth/service";
import { readPulse } from "@/features/auth/pulse";
import type { SessionUser, UserRole } from "@/features/auth/types";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import type { Dictionary } from "@/i18n/en";
import { withUserDb } from "@/lib/db";

export interface PageContext {
  user: SessionUser;
  locale: AppLocale;
  dict: Dictionary;
  sessionId: string | null;
  pulse: string;
}

/** Call before reading any data, so a change made while the page loads is still noticed. */
export async function requirePage(
  options: { roles?: ReadonlyArray<UserRole>; sessionId?: string } = {}
): Promise<PageContext> {
  const user = await getCurrentSessionUser();
  if (!user) redirect("/sign-in");
  if (user.mfaRequired && !user.mfaVerified) redirect("/mfa");
  if (options.roles && !options.roles.includes(user.role)) notFound();
  const sessionId = options.sessionId ?? null;
  if (sessionId && !isUuid(sessionId)) notFound();
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value ?? user.language);
  const pulse = await withUserDb(user.id, (client) => readPulse(client, sessionId));
  return { user, locale, dict: getDictionary(locale), sessionId, pulse };
}

export function isUuid(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

export const STAFF: ReadonlyArray<UserRole> = ["admin", "portfolio_manager"];

type ErrorKey = keyof Dictionary["errors"];

export class AppError extends Error {
  constructor(
    readonly key: ErrorKey,
    readonly field?: string,
    readonly status = 400
  ) {
    super(key);
  }
}

/** Things a person may override. Thrown before anything is saved; the form asks, then sends confirmed. */
export class Warnings extends Error {
  constructor(readonly list: ReadonlyArray<string>) {
    super("warnings");
  }
}

const FIELD_FOR_RULE: Partial<Record<ErrorKey, string>> = {
  anchor_limit_exceeded: "mentorId",
  anchor_duration_requires_override: "overrideReason",
  session_requires_active_assignment: "assignmentId",
  session_after_assignment: "date",
  move_requires_reason: "reason",
};

/** Turns a refusal by the database into the sentence a person should read. Anything else is a fault. */
function explain(err: unknown, dict: Dictionary): AppError | null {
  if (err instanceof AppError) return err;
  const { code, message } = err as { code?: string; message?: string };
  if (code === "42501") return new AppError("noAccess", undefined, 403);
  if (code === "23505") return new AppError("duplicate");
  const rule = /^([a-z_]+):/.exec(message ?? "")?.[1];
  if (code === "23514" && rule && rule in dict.errors) {
    return new AppError(rule as ErrorKey, FIELD_FOR_RULE[rule as ErrorKey]);
  }
  return null;
}

export interface RouteInput<T> {
  user: SessionUser;
  input: T;
  /** The [id] in the address, already checked to be a UUID. Empty on routes without one. */
  id: string;
  client: PoolClient;
  dict: Dictionary;
  /** Runs once the change is saved, and may add to the answer. A failure is reported to the person but undoes nothing. */
  afterSave: (task: () => Promise<object | void>) => void;
}

/** One guarded entry for every change a signed-in person makes: origin, session, input, then row level security. */
export function userRoute<S extends z.ZodType>(
  schema: S,
  handler: (args: RouteInput<z.output<S>>) => Promise<object>,
  options: { keepSessionAlive: boolean } = { keepSessionAlive: true }
) {
  return async (
    request: NextRequest,
    context: { params: Promise<{ id?: string }> }
  ): Promise<NextResponse> => {
    const user = await getCurrentSessionUser(undefined, options.keepSessionAlive);
    const locale = resolveLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value ?? user?.language);
    const dict = getDictionary(locale);
    const refuse = (error: AppError) =>
      jsonNoStore({ error: dict.errors[error.key], field: error.field }, error.status);

    if (!assertSameOrigin(request)) return refuse(new AppError("noAccess", undefined, 403));
    if (!user || (user.mfaRequired && !user.mfaVerified)) return refuse(new AppError("noAccess", undefined, 401));

    // Next.js passes no params at all to a route without [id], although its type says otherwise.
    const id = (await context.params)?.id ?? "";
    if (id && !isUuid(id)) return refuse(new AppError("noAccess", undefined, 404));

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const key = issue && issue.message in dict.errors ? (issue.message as ErrorKey) : "checkField";
      return refuse(new AppError(key, issue?.path[0]?.toString()));
    }

    const tasks: Array<() => Promise<object | void>> = [];
    let body: object;
    try {
      body = await withUserDb(user.id, (client) =>
        handler({ user, input: parsed.data, id, client, dict, afterSave: (task) => tasks.push(task) })
      );
    } catch (err) {
      if (err instanceof Warnings) return jsonNoStore({ warnings: err.list }, 409);
      const known = explain(err, dict);
      if (known) return refuse(known);
      console.error("Request failed", { code: (err as { code?: string }).code ?? "unknown" });
      return jsonNoStore({ error: dict.errors.notSaved }, 500);
    }

    for (const task of tasks) {
      try {
        body = { ...body, ...(await task()) };
      } catch {
        console.error("A task after saving failed");
        body = { ...body, notice: dict.page.emailFailed, onward: dict.page.goOn };
      }
    }
    return jsonNoStore(body);
  };
}

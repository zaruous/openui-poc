/**
 * agy (Antigravity CLI) as the model, in "service" mode: one warm `agy --print` process is kept
 * ready so a request does not wait for the CLI to boot. Each request takes the warm process
 * (a fresh conversation), and a new one starts in the background for the next request.
 *
 * The process runs in an empty workspace folder in the default permission mode, so its own
 * file and shell tools have nothing to read and cannot run commands; the research loop feeds
 * it Confluence data instead.
 */
import fs from "node:fs";
import path from "node:path";

import * as agyClient from "./agy-client.cjs";

export interface AgyTurn {
  status: string;
  ok: boolean;
  reply: string;
  error: string;
  durationSeconds: number;
  conversationId: string | null;
}

export interface AgySessionLike {
  conversationId: string | null;
  start(): Promise<unknown>;
  send(
    text: string,
    handlers?: { onDelta?: (delta: string) => void; onStep?: (step: { type: string; name: string; state: string }) => void },
  ): Promise<AgyTurn>;
  close(): Promise<void>;
  kill(): void;
}

type AgyModule = {
  AgySession: new (options: Record<string, unknown>) => AgySessionLike;
  checkAgyCli: () => { command: string; version: string };
};

const agyModule = agyClient as unknown as AgyModule;

const WORKSPACE = path.resolve(process.env.AGY_WORKSPACE || path.join(process.cwd(), ".agy-workspace"));

function options() {
  fs.mkdirSync(WORKSPACE, { recursive: true });
  return {
    cwd: WORKSPACE,
    model: process.env.AGY_MODEL || null,
    effort: process.env.AGY_EFFORT || null,
    timeoutSec: Number(process.env.AGY_TIMEOUT) || 600,
    disableSlashCommands: true,
    onWarning: (w: string) => console.warn(`[agy] ${w}`),
  };
}

type Pool = { spare: Promise<AgySessionLike> | null };
const globalPool = globalThis as unknown as { __agyPool?: Pool };
const pool: Pool = (globalPool.__agyPool ??= { spare: null });

function startSession(): Promise<AgySessionLike> {
  const session = new agyModule.AgySession(options());
  return session.start().then(() => session);
}

/** A started session with a fresh conversation. Keeps one more warming for the next call. */
export async function acquireSession(): Promise<AgySessionLike> {
  let session: AgySessionLike | null = null;
  if (pool.spare) {
    const spare = pool.spare;
    pool.spare = null;
    session = await spare.catch(() => null);
  }
  if (!session) session = await startSession();
  if (process.env.AGY_PREWARM !== "0") {
    pool.spare = startSession();
    pool.spare.catch((error) => {
      console.warn(`[agy] prewarm failed: ${error instanceof Error ? error.message : error}`);
      pool.spare = null;
    });
  }
  return session;
}

export function agyInfo(): { version: string; model: string } {
  try {
    const { version } = agyModule.checkAgyCli();
    return { version, model: process.env.AGY_MODEL || "(agy default)" };
  } catch (error) {
    return { version: `unavailable: ${error instanceof Error ? error.message : error}`, model: "" };
  }
}

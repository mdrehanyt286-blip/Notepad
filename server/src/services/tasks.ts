import { config } from '../config.js';
import { all, one, notify, now, parseJSON, run } from '../db.js';
import { defaultProviderFor, getChatAdapter } from '../providers/chat.js';
import { textOf } from '../providers/base.js';

export type TaskRow = {
  id: string; user_id: string; title: string; prompt: string; status: string;
  steps: string; current_step: number; result: string; error: string; retries: number;
  scheduled_at: string | null; created_at: string; updated_at: string; completed_at: string | null;
};

type Listener = (task: any) => void;
const listeners = new Set<Listener>();
const active = new Set<string>();

export function subscribeTasks(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publicTask(row: TaskRow) {
  return {
    id: row.id, title: row.title, prompt: row.prompt, status: row.status,
    steps: parseJSON<any[]>(row.steps, []), current_step: row.current_step,
    result: row.result, error: row.error, retries: row.retries,
    scheduled_at: row.scheduled_at, created_at: row.created_at, updated_at: row.updated_at, completed_at: row.completed_at,
  };
}

function emit(id: string) {
  const row = one<TaskRow>('SELECT * FROM tasks WHERE id = ?', id);
  if (!row) return;
  const task = publicTask(row);
  for (const listener of listeners) {
    try { listener(task); } catch { /* ignore dead clients */ }
  }
}

export async function planSteps(userId: string, prompt: string): Promise<any[]> {
  try {
    const adapter = getChatAdapter(defaultProviderFor(userId), userId);
    const res = await adapter.chat([
      { role: 'system', content: 'Plan this task as 1-4 concrete steps. Return ONLY JSON: {"steps":[{"title":"short step title","instruction":"what to do"}]}. No prose.' },
      { role: 'user', content: prompt.slice(0, 3000) },
    ], { maxTokens: 300, temperature: 0 });
    const cleaned = res.text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1));
    if (Array.isArray(parsed.steps) && parsed.steps.length) {
      return parsed.steps.slice(0, 4).map((s: any) => ({ title: String(s.title || 'Step').slice(0, 120), instruction: String(s.instruction || s.title || '').slice(0, 1000), status: 'pending' }));
    }
  } catch { /* fallback to single step */ }
  return [{ title: 'Execute task', instruction: prompt.slice(0, 1000), status: 'pending' }];
}

export function startTask(id: string) {
  const task = one<TaskRow>('SELECT * FROM tasks WHERE id = ?', id);
  if (!task || task.status === 'running' || active.has(id)) return task;
  if (task.scheduled_at && new Date(task.scheduled_at).getTime() > Date.now()) return task;
  active.add(id);
  run('UPDATE tasks SET status = ?, error = ?, updated_at = ? WHERE id = ?', 'running', '', now(), id);
  emit(id);

  void (async () => {
    const outputs: string[] = [];
    try {
      const steps = parseJSON<any[]>(task.steps, []);
      const adapter = getChatAdapter(defaultProviderFor(task.user_id), task.user_id);
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        steps[i] = { ...step, status: 'running' };
        run('UPDATE tasks SET steps = ?, current_step = ? WHERE id = ?', JSON.stringify(steps), i + 1, id);
        emit(id);
        const result = await adapter.chat([
          { role: 'system', content: `You are executing step ${i + 1}/${steps.length} of a multi-step task titled "${task.title}". Produce the concrete output for this step. Be concise and factual. If you cannot do it, explain why — never fabricate results.` },
          { role: 'user', content: `${step.instruction || step.title}\n\nOverall goal: ${task.prompt}` },
        ], { maxTokens: Math.min(config.maxTokens, 1500) });
        outputs.push(`### ${step.title}\n${textOf(result.text)}`);
        steps[i] = { ...step, status: 'done', output: textOf(result.text).slice(0, 4000) };
        run('UPDATE tasks SET steps = ? WHERE id = ?', JSON.stringify(steps), id);
        emit(id);
      }
      run('UPDATE tasks SET status = ?, result = ?, current_step = ?, updated_at = ?, completed_at = ? WHERE id = ?',
        'completed', outputs.join('\n\n').slice(0, 30000), steps.length, now(), now(), id);
      notify(task.user_id, `Task completed: ${task.title}`, 'success');
    } catch (err: any) {
      const message = String(err?.message || err).slice(0, 1000);
      run('UPDATE tasks SET status = ?, error = ?, updated_at = ? WHERE id = ?', 'failed', message, now(), id);
      notify(task.user_id, `Task failed: ${task.title} — ${message.slice(0, 160)}`, 'error');
    } finally {
      active.delete(id);
      emit(id);
    }
  })();
  return one<TaskRow>('SELECT * FROM tasks WHERE id = ?', id);
}

/** Kick off tasks whose scheduled time has arrived (called on startup and each CLIENT poll). */
export function startDueTasks() {
  const due = all<TaskRow>('SELECT * FROM tasks WHERE status IN (?,?) AND scheduled_at IS NOT NULL AND scheduled_at <= ?', 'pending', 'queued', now());
  for (const task of due) startTask(task.id);
}

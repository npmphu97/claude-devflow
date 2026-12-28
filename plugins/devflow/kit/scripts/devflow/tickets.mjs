// A repo may take its work from a ticket board instead of task-queue.md (.devflow.json "tickets"). The scripts
// stay offline: the agent reads and writes the board itself (skill tickets); this only tells the session about it.
import { RUNTIME } from './runtime.mjs';

/** The SessionStart lines for a configured board, or null when the repo uses the local task queue. */
export function ticketNotice(cfg) {
  const t = cfg.tickets;
  if (!t?.board) return null;
  return `=== Tickets: this repo takes work from a ${t.board} board (skill ${RUNTIME.skillRef('tickets')}), not task-queue.md ===\n`
    + `data source: ${t.tasks ?? '(missing tickets.tasks in .devflow.json)'}${t.project ? ` · project: ${t.project}` : ''}\n`
    + 'Re-read the ticket comments before each phase; prefix your comments with your agent name.';
}

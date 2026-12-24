// Who is spending: every AI request made while run() is on the stack is billed to this piece of work.
// { sid, work, ref, label, paid(cost) }   work: one id for all the requests of a task · ref: the record it is for
import { AsyncLocalStorage } from 'node:async_hooks';

const at = new AsyncLocalStorage();
export const bill = (to, fn) => at.run(to, fn);
export const payer = () => at.getStore() || {};

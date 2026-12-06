import { pendingAppr } from '../features/billing/payments.js';
import { callsDue } from '../features/calendar/followups.js';
import { tq } from '../features/front-desk/queue.js';
import { invAlerts } from '../features/inventory/inventory.js';
import { labNotCollected, labOverdue, labToCall, labToSend } from '../features/lab/lab.js';
export const navCounts = (db) => ({
  '/front-desk': tq(db).filter((x) => x.status === 'checkout').length + db.patients.filter((p) => !p.verified).length,
  '/calendar': callsDue(db).length,
  '/doctor': tq(db).filter((x) => x.status === 'waiting').length,
  '/clinic': pendingAppr(db).length,
  '/inventory': invAlerts(db).length,
  '/lab': labToSend(db).length + labNotCollected(db).length + labOverdue(db).length + labToCall(db).length,
});

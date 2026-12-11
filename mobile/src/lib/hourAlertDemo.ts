import { JOB_BUDGETS } from '../../../content/jobBudgetSeed';
import { SEED_USERS } from '../../../content/publicSeed';
import {
  addDays,
  decideAlerts,
  emailsFor,
  type AlertSettings,
  type AppNotification,
  type HourEmail,
  type JobCheck,
  type StoredAlert,
} from '../../../shared/hourAlerts';
import { countableLines, usedHours, type JobBudget } from '../../../shared/jobHours';
import { localISODate } from '../../../shared/timesheet';

const LINK = 'https://loganmulliron.github.io/mull-iron-app';
const LOGO = 'https://loganmulliron.github.io/mull-iron-app/favicon.ico';

export type AlertDb = {
  seq: number;
  weeks: { status: string; foremanId: string; lines: { jobNumber: string; workerName: string; workDate: string; regularHours: number; overtimeHours: number }[] }[];
  budgets?: JobBudget[];
  hourAlerts?: StoredAlert[];
  notifications?: AppNotification[];
  alertEnabled?: boolean;
  alertThresholds?: number[];
  alertCc?: string[];
};

const overBudgetMail = emailsFor(
  {
    send: [
      {
        job: { jobNumber: '260152', jobName: 'East tower (example)', allotted: 70, used: 90, last7: 10, pmUserId: 'user-jordan' },
        threshold: 100,
        percent: 128.57,
        remaining: -20,
        projected: null,
      },
    ],
    reset: [],
  },
  SEED_USERS.map((user) => ({ ...user, fieldSuperintendent: user.fieldSuperintendent, projectManager: user.projectManager || user.role === 'pm' })),
  { enabled: true, thresholds: [90, 100], cc: [] },
  LINK,
  LOGO,
)[0];

export function seedHourAlerts(): StoredAlert[] {
  return [90, 100].map((threshold) => ({
    jobNumber: '260152',
    threshold,
    sentAt: '2026-11-28T15:00:00.000Z',
    recipients: ['Jordan Reyes', 'Morgan Blake'],
  }));
}

export function seedNotifications(): AppNotification[] {
  return ['user-jordan', 'user-morgan'].map((userId) => ({
    id: `note-260152-100-${userId}`,
    userId,
    jobNumber: '260152',
    threshold: 100,
    title: overBudgetMail.subject,
    body: overBudgetMail.text,
    createdAt: '2026-11-28T15:00:00.000Z',
    readAt: null,
    subject: overBudgetMail.subject,
    html: overBudgetMail.html,
    text: overBudgetMail.text,
    sentTo: overBudgetMail.sentTo,
  }));
}

function settingsOf(db: AlertDb): AlertSettings {
  return {
    enabled: db.alertEnabled !== false,
    thresholds: db.alertThresholds?.length ? db.alertThresholds : [90, 100],
    cc: db.alertCc ?? [],
  };
}

export function checkDemoHours(db: AlertDb, today = localISODate(new Date())): HourEmail[] {
  if (!Array.isArray(db.hourAlerts)) db.hourAlerts = seedHourAlerts();
  if (!Array.isArray(db.notifications)) db.notifications = seedNotifications();
  if (!Array.isArray(db.budgets)) db.budgets = JSON.parse(JSON.stringify(JOB_BUDGETS)) as JobBudget[];
  const from = addDays(today, -6);
  const lines = countableLines(db.weeks);
  const jobs: JobCheck[] = db.budgets.map((budget) => ({
    jobNumber: budget.jobNumber,
    jobName: budget.jobName,
    allotted: budget.fieldHours + budget.shopHours,
    used: usedHours(lines, budget.jobNumber),
    last7: usedHours(lines, budget.jobNumber, from, today),
    pmUserId: budget.pmUserId,
  }));
  const change = decideAlerts(jobs, db.hourAlerts, settingsOf(db), today);
  db.hourAlerts = db.hourAlerts.filter((alert) => !change.reset.some((item) => item.jobNumber === alert.jobNumber && item.threshold === alert.threshold));
  const people = SEED_USERS.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    fieldSuperintendent: user.fieldSuperintendent,
    projectManager: user.projectManager === true || user.role === 'pm',
  }));
  const emails = emailsFor(change, people, settingsOf(db), LINK, LOGO);
  const now = new Date().toISOString();
  for (const email of emails) {
    db.hourAlerts.push({ jobNumber: email.jobNumber, threshold: email.threshold, sentAt: now, recipients: email.sentTo.split(', ').filter(Boolean) });
    for (const userId of email.userIds) {
      db.seq += 1;
      db.notifications.unshift({
        id: `note-${db.seq}`,
        userId,
        jobNumber: email.jobNumber,
        threshold: email.threshold,
        title: email.subject,
        body: email.text,
        createdAt: now,
        readAt: null,
        subject: email.subject,
        html: email.html,
        text: email.text,
        sentTo: email.sentTo,
      });
    }
  }
  return emails;
}

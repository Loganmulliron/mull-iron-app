import type { Contact, JobSite } from './types';
import type { Role } from '../shared/types';

export const DEMO_PASSWORD = 'demo1234';

export type SeedUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  phone: string;
  title: string;
  department: string;
  safetyCoordinator?: boolean;
  fieldSuperintendent?: boolean;
};

/** Demo people. Emails are @example.com. None of these are real employees. */
export const SEED_USERS: SeedUser[] = [
  {
    id: 'user-avery',
    email: 'avery.chen@example.com',
    name: 'Avery Chen',
    role: 'admin',
    phone: '(216) 555-0101',
    title: 'Safety Manager',
    department: 'Safety',
    safetyCoordinator: true,
  },
  {
    id: 'user-dana',
    email: 'dana.okonkwo@example.com',
    name: 'Dana Okonkwo',
    role: 'foreman',
    phone: '(216) 555-0102',
    title: 'Foreman',
    department: 'Field',
  },
  {
    id: 'user-marcus',
    email: 'marcus.hale@example.com',
    name: 'Marcus Hale',
    role: 'worker',
    phone: '(216) 555-0103',
    title: 'Ironworker',
    department: 'Field',
  },
  {
    id: 'user-priya',
    email: 'priya.shah@example.com',
    name: 'Priya Shah',
    role: 'worker',
    phone: '(216) 555-0104',
    title: 'Ironworker',
    department: 'Field',
  },
  {
    id: 'user-luis',
    email: 'luis.romero@example.com',
    name: 'Luis Romero',
    role: 'worker',
    phone: '(216) 555-0105',
    title: 'Ironworker',
    department: 'Field',
  },
  {
    id: 'user-parker',
    email: 'parker.singh@example.com',
    name: 'Parker Singh',
    role: 'shop',
    phone: '(216) 555-0120',
    title: 'Shop',
    department: 'Shop',
  },
  {
    id: 'user-morgan',
    email: 'morgan.blake@example.com',
    name: 'Morgan Blake',
    role: 'foreman',
    phone: '(216) 555-0114',
    title: 'Field Superintendent',
    department: 'Field',
    fieldSuperintendent: true,
  },
];

export const DEMO_LOGINS = {
  admin: SEED_USERS[0],
  foreman: SEED_USERS[1],
  worker: SEED_USERS[2],
  shop: SEED_USERS[5],
  superintendent: SEED_USERS[6],
};

export const SITES: JobSite[] = [
  {
    id: 'site-2401',
    name: 'Progressive Field steel (example)',
    jobNumber: '2401',
    active: true,
    latitude: 41.4962,
    longitude: -81.6852,
    siteAddress: 'EXAMPLE — 2401 Ontario St, Cleveland, OH 44115',
    gateGps:
      'EXAMPLE — Gate B off Eagle Ave. Demo pin 41.4960, -81.6850. Do not give this pin to 911.',
    hospital:
      'EXAMPLE — MetroHealth Medical Center, 2500 MetroHealth Dr, Cleveland, OH 44109, (216) 555-0190',
    trauma: 'EXAMPLE — MetroHealth trauma, same campus, (216) 555-0191',
    aed: 'EXAMPLE — Gang box at column line C-4, ground floor',
    kit: "EXAMPLE — Foreman's truck and the job shanty",
    eyewash: 'EXAMPLE — Connex by the laydown gate',
    coolingShelter: 'EXAMPLE — Heated shanty west of the laydown yard',
    firstAiders: 'EXAMPLE — Marcus Hale, (216) 555-0103',
    foreman: 'EXAMPLE — Dana Okonkwo, (216) 555-0102',
    safetyMgr: 'EXAMPLE — Avery Chen, (216) 555-0101',
    gcContact: 'EXAMPLE — Harbor GC superintendent Alex Quinn, (216) 555-0144',
    steward: 'EXAMPLE — Casey Brooks, Local 17, (216) 555-0170',
    companyOffice: 'EXAMPLE — Mull Iron office, (216) 555-0100',
    rescue:
      'EXAMPLE — Boom lift and rescue kit in the gang box. Named rescuers: Dana Okonkwo, (216) 555-0102, and Luis Romero, (216) 555-0105. Match the written fall rescue plan before use.',
  },
  {
    id: 'site-2512',
    name: 'E. 9th tower (example)',
    jobNumber: '2512',
    active: true,
    latitude: 41.4995,
    longitude: -81.6905,
    siteAddress: 'EXAMPLE — 901 E. 9th St, Cleveland, OH 44114',
    gateGps:
      'EXAMPLE — North hoist gate. Demo pin 41.5030, -81.6900. Do not give this pin to 911.',
    hospital:
      'EXAMPLE — UH Cleveland Medical Center, 11100 Euclid Ave, Cleveland, OH 44106, (216) 555-0188',
    trauma: 'EXAMPLE — UH Cleveland trauma, same campus, (216) 555-0189',
    aed: 'EXAMPLE — Hoist lobby, level 1, red cabinet',
    kit: 'EXAMPLE — Connex A, laydown on Rockwell',
    eyewash: 'EXAMPLE — Wash station at the fab tent',
    coolingShelter: 'EXAMPLE — Enclosed deck on level 2, west side',
    firstAiders: 'EXAMPLE — Priya Shah, (216) 555-0104',
    foreman: 'EXAMPLE — Dana Okonkwo, (216) 555-0102',
    safetyMgr: 'EXAMPLE — Avery Chen, (216) 555-0101',
    gcContact: 'EXAMPLE — Lakeside GC superintendent Remy Cole, (216) 555-0166',
    steward: 'EXAMPLE — Casey Brooks, Local 17, (216) 555-0170',
    companyOffice: 'EXAMPLE — Mull Iron office, (216) 555-0100',
    rescue:
      'EXAMPLE — Stair tower plus rescue kit on level 1. Named rescuers: Dana Okonkwo, (216) 555-0102, and Priya Shah, (216) 555-0104. Match the written fall rescue plan before use.',
  },
];

export const CONTACTS: Contact[] = [
  ...SEED_USERS.map((user) => ({
    id: `contact-${user.id}`,
    name: user.name,
    title: user.title,
    department: user.department,
    phone: user.phone,
    email: user.email,
    active: true,
  })),
  {
    id: 'contact-sam',
    name: 'Sam Patel',
    title: 'Estimator',
    department: 'Office',
    phone: '(216) 555-0110',
    email: 'sam.patel@example.com',
    active: true,
  },
  {
    id: 'contact-riley',
    name: 'Riley Nguyen',
    title: 'Office Manager',
    department: 'Office',
    phone: '(216) 555-0111',
    email: 'riley.nguyen@example.com',
    active: true,
  },
  {
    id: 'contact-casey',
    name: 'Casey Brooks',
    title: 'Union Steward (example)',
    department: 'Ironworkers Local 17',
    phone: '(216) 555-0170',
    email: 'casey.brooks@example.com',
    active: true,
  },
  {
    id: 'contact-office',
    name: 'Mull Iron Office',
    title: 'Main line (example)',
    department: 'Office',
    phone: '(216) 555-0100',
    email: 'office@example.com',
    active: true,
  },
];

export type DirectoryPerson = { id: string; name: string; trade: string };

/** Logins plus the rest of the directory, except the main office line. */
export function companyDirectory(): DirectoryPerson[] {
  const people: DirectoryPerson[] = SEED_USERS.map((user) => ({
    id: user.id,
    name: user.name,
    trade: user.title,
  }));
  for (const contact of CONTACTS) {
    if (contact.id === 'contact-office' || contact.id.startsWith('contact-user-')) continue;
    people.push({ id: contact.id, name: contact.name, trade: contact.title });
  }
  return people.sort((a, b) => a.name.localeCompare(b.name));
}

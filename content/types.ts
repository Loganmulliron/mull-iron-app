export type ScenarioField = {
  key: string;
  label: string;
};

export type Scenario = {
  id: string;
  color: string;
  group: string;
  tile: string;
  sub: string;
  title: string;
  call: string;
  steps: string[];
  donts: string[];
  flags: string[];
  after: string;
  seeAlso: string[];
  field?: ScenarioField;
};

export type EmergencyField = {
  key: EmergencyKey;
  label: string;
};

export type EmergencyKey =
  | 'siteAddress'
  | 'gateGps'
  | 'hospital'
  | 'trauma'
  | 'aed'
  | 'kit'
  | 'eyewash'
  | 'coolingShelter'
  | 'firstAiders'
  | 'foreman'
  | 'safetyMgr'
  | 'gcContact'
  | 'steward'
  | 'companyOffice'
  | 'rescue';

export type EmergencyInfo = Record<EmergencyKey, string>;

export type JobSite = EmergencyInfo & {
  id: string;
  name: string;
  jobNumber: string;
  active: boolean;
  latitude?: number;
  longitude?: number;
};

export type Contact = {
  id: string;
  name: string;
  title: string;
  department: string;
  phone: string;
  email: string;
  active: boolean;
};

export type Hotline = {
  label: string;
  display: string;
  dial: string;
};

export type WebLink = {
  label: string;
  url: string;
};

export type NotifyPage = {
  title: string;
  sections: { heading: string; bullets: string[] }[];
  witnesses: { key: string; label: string }[];
  flags: string[];
};

export type ReviewerPage = {
  title: string;
  intro: string;
  paragraphs: string[];
  tbcItems: string[];
};

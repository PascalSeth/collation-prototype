// ─── Types ───────────────────────────────────────────────────────────────────

export type EventType =
  | 'Presidential Primary'
  | 'Parliamentary Primary'
  | 'Constituency Executive'
  | 'Regional Executive'
  | 'National Executive';

export type EventStatus = 'Upcoming' | 'Active' | 'Completed';
export type EventScope  = 'national' | 'regional' | 'constituency';

export interface Candidate {
  id:           string;
  name:         string;
  shortName:    string;   // surname / display name
  code:         string;   // 2–3 letter avatar code
  currentRole:  string;   // current party position
  colorClass:   string;   // tailwind bg class (e.g. 'bg-emerald-500')
  textClass:    string;   // tailwind text class
  borderClass:  string;   // tailwind border class
  bgLightClass: string;   // light bg for cards/badges
  colorHex:     string;   // hex code for chart colors (e.g. '#10b981')
  photoPath?:   string;   // Supabase storage path
  photoUrl?:    string;   // Resolved display URL (from API or legacy local path)
  ballotPosition?: number;
}

export interface ElectionEvent {
  id:               string;
  name:             string;
  type:             EventType;
  date:             string;
  status:           EventStatus;
  scope:            EventScope;
  region?:          string;  // if regional scope
  constituency?:    string;  // if constituency scope
  candidates:       Candidate[];
  registeredMembers:   number;
  totalVotingCenters:  number;
  reportingCenters:    number;
  description:         string;
}

// ─── Candidates ───────────────────────────────────────────────────────────────

export const CANDIDATES_PRESIDENTIAL: Candidate[] = [
  {
    id:           'jdm',
    name:         'John Dramani Mahama',
    shortName:    'Mahama',
    code:         'JDM',
    currentRole:  'Former President / Flagbearer',
    colorClass:   'bg-emerald-500',
    textClass:    'text-emerald-700',
    borderClass:  'border-emerald-300',
    bgLightClass: 'bg-emerald-50',
    colorHex:     '#10b981',
    photoUrl:     '/candidates/jdm.png',
  },
  {
    id:           'sag',
    name:         'Samuel A. Gyimah',
    shortName:    'Gyimah',
    code:         'SAG',
    currentRole:  'NDC National Organizer',
    colorClass:   'bg-blue-500',
    textClass:    'text-blue-700',
    borderClass:  'border-blue-300',
    bgLightClass: 'bg-blue-50',
    colorHex:     '#3b82f6',
    photoUrl:     '/candidates/sag.png',
  },
  {
    id:           'akm',
    name:         'Abena K. Mensah',
    shortName:    'Mensah',
    code:         'AKM',
    currentRole:  'NDC Women\'s Organizer / MP',
    colorClass:   'bg-purple-500',
    textClass:    'text-purple-700',
    borderClass:  'border-purple-300',
    bgLightClass: 'bg-purple-50',
    colorHex:     '#a855f7',
    photoUrl:     '/candidates/akm.png',
  },
  {
    id:           'kao',
    name:         'Kofi A. Ofori',
    shortName:    'Ofori',
    code:         'KAO',
    currentRole:  'Ahafo Regional Chairman',
    colorClass:   'bg-amber-500',
    textClass:    'text-amber-700',
    borderClass:  'border-amber-300',
    bgLightClass: 'bg-amber-50',
    colorHex:     '#f59e0b',
    photoUrl:     '/candidates/kao.png',
  },
];

export const CANDIDATES_CONSTITUENCY_CHAIR: Candidate[] = [
  {
    id:           'kwame-a',
    name:         'Kwame Asante',
    shortName:    'Asante',
    code:         'KA',
    currentRole:  'Branch Secretary',
    colorClass:   'bg-emerald-500',
    textClass:    'text-emerald-700',
    borderClass:  'border-emerald-300',
    bgLightClass: 'bg-emerald-50',
    colorHex:     '#10b981',
    photoUrl:     '/candidates/kwame-a.png',
  },
  {
    id:           'ama-d',
    name:         'Ama Darko',
    shortName:    'Darko',
    code:         'AD',
    currentRole:  'Youth Organizer',
    colorClass:   'bg-blue-500',
    textClass:    'text-blue-700',
    borderClass:  'border-blue-300',
    bgLightClass: 'bg-blue-50',
    colorHex:     '#3b82f6',
    photoUrl:     '/candidates/ama-d.png',
  },
  {
    id:           'kojo-m',
    name:         'Kojo Mensah',
    shortName:    'Mensah',
    code:         'KM',
    currentRole:  'Constituency Treasurer',
    colorClass:   'bg-amber-500',
    textClass:    'text-amber-700',
    borderClass:  'border-amber-300',
    bgLightClass: 'bg-amber-50',
    colorHex:     '#f59e0b',
    photoUrl:     '/candidates/kojo-m.png',
  },
];

// ─── Events ───────────────────────────────────────────────────────────────────

export const ELECTION_EVENTS: ElectionEvent[] = [];

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const statusConfig: Record<EventStatus, { color: string; dot: string }> = {
  Active:    { color: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500 animate-pulse' },
  Upcoming:  { color: 'bg-blue-50 text-blue-600 border-blue-200',          dot: 'bg-blue-400' },
  Completed: { color: 'bg-slate-100 text-slate-500 border-slate-200',      dot: 'bg-slate-400' },
};

export const typeConfig: Record<EventType, string> = {
  'Presidential Primary':     'bg-emerald-900/20 text-emerald-300 border-emerald-700/40',
  'Parliamentary Primary':    'bg-blue-900/20 text-blue-300 border-blue-700/40',
  'Constituency Executive':   'bg-purple-900/20 text-purple-300 border-purple-700/40',
  'Regional Executive':       'bg-amber-900/20 text-amber-300 border-amber-700/40',
  'National Executive':       'bg-red-900/20 text-red-300 border-red-700/40',
};

export function getActiveEvent(): ElectionEvent {
  return ELECTION_EVENTS.find(e => e.status === 'Active') ?? ELECTION_EVENTS[0];
}

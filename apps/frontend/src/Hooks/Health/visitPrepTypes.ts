import type { DiaryKind } from "./healthTypes";

export interface VisitComplaint {
  kind: DiaryKind;
  bodyArea: string | null;
  count: number;
  maxIntensity: number | null;
  first: string;
  last: string;
  linked: boolean;
  triggers: string[];
  texts: string[];
}

export interface VisitPrep {
  appointment: { id: string; at: string; specialty: string; doctor: string | null; reason: string | null; condition: { id: string; name: string; status: string } | null };
  since: string;
  sinceSource: 'PREVIOUS_VISIT' | 'DEFAULT';
  until: string;
  previous: { at: string; doctor: string | null; notes: string | null; followUpDate: string | null } | null;
  complaints: VisitComplaint[];
  medications: { name: string; kind: string; substance: string | null; dose: string | null; times: string[]; asNeeded: boolean; since: string | null; forCondition: string | null }[];
  exams: { title: string; status: string; date: string | null; scheduledAt: string | null; summary: string | null }[];
  labs: { day: string; lab: string | null; outOfRange: { name: string; value: number | null; valueText: string | null; unit: string | null; flag: string; refText: string | null }[] }[];
  illnesses: { name: string; start: string; end: string | null; symptoms: string | null; medication: string | null }[];
}

export type Specialty =
  | 'GENERAL'
  | 'DENTIST'
  | 'EYES'
  | 'DERMATOLOGY'
  | 'CARDIOLOGY'
  | 'ORTHOPEDICS'
  | 'PHYSIOTHERAPY'
  | 'PSYCHOLOGY'
  | 'OTHER';
export type ExamKind = 'XRAY' | 'ULTRASOUND' | 'CT' | 'MRI' | 'ECG' | 'ENDOSCOPY' | 'OTHER';
export type ExamStatus = 'REQUESTED' | 'SCHEDULED' | 'DONE';
export type VisionKind = 'GLASSES' | 'CONTACTS';
export type UpcomingKind = 'APPOINTMENT' | 'FOLLOW_UP' | 'VACCINE' | 'LENS' | 'EXAM';
export type VaccineStatus = 'PLANNED' | 'TAKEN' | 'SKIPPED';
export type VaccineDueSource = 'BOOKLET' | 'DOCTOR' | 'NURSE' | 'NATIONAL_PLAN' | 'OTHER';
export type VaccineSite = 'LEFT_ARM' | 'RIGHT_ARM' | 'LEFT_LEG' | 'RIGHT_LEG' | 'ORAL' | 'OTHER';
export type HealthFileOwner = 'exam' | 'vaccine' | 'illness' | 'condition';

export interface HealthFile {
  id: string;
  mime: string;
  size: number;
  originalName: string | null;
  caption: string | null;
  takenOn: string | null;
  hasThumb: boolean;
  createdAt: string;
}

export interface Appointment {
  id: string;
  at: string;
  timeZone: string | null;
  specialty: Specialty;
  doctor: string | null;
  place: string | null;
  reason: string | null;
  notes: string | null;
  followUpDate: string | null;
  durationMin: number | null;
  conditionId: string | null;
}

export interface AppointmentPayload {
  at: string;
  timeZone: string;
  specialty: Specialty;
  doctor: string | null;
  place: string | null;
  reason: string | null;
  notes: string | null;
  followUpDate: string | null;
  durationMin: number | null;
  conditionId: string | null;
}

export interface Vaccine {
  id: string;
  name: string;
  status: VaccineStatus;
  date: string | null;
  dueDate: string | null;
  dueSource: VaccineDueSource | null;
  dose: string | null;
  lot: string | null;
  place: string | null;
  administeredBy: string | null;
  site: VaccineSite | null;
  reaction: string | null;
  notes: string | null;
  files: HealthFile[];
}

export interface VaccinePayload extends Omit<Vaccine, 'id' | 'files'> {
  nextDueDate: string | null;
}

export interface MedicalExam {
  id: string;
  status: ExamStatus;
  date: string | null;
  scheduledAt: string | null;
  kind: ExamKind;
  title: string;
  bodyPart: string | null;
  bodyArea: string | null;
  requestedBy: string | null;
  appointmentId: string | null;
  conditionId: string | null;
  illnessId: string | null;
  findings: string | null;
  summary: string | null;
  hasPdf: boolean;
  fileName: string | null;
  files: HealthFile[];
}

export type ExamPayload = Omit<MedicalExam, 'id' | 'hasPdf' | 'fileName' | 'files'>;

export interface ExtractedExam {
  date: string | null;
  kind: ExamKind;
  title: string | null;
  bodyPart: string | null;
  findings: string | null;
  summary: string | null;
}

export interface IllnessEpisode {
  id: string;
  name: string;
  startDate: string;
  endDate: string | null;
  symptoms: string | null;
  medication: string | null;
  notes: string | null;
  conditionId: string | null;
  files: HealthFile[];
}

export type IllnessPayload = Omit<IllnessEpisode, 'id' | 'files'>;

export interface VisionPrescription {
  id: string;
  date: string;
  kind: VisionKind;
  rightSphere: number | null;
  rightCylinder: number | null;
  rightAxis: number | null;
  leftSphere: number | null;
  leftCylinder: number | null;
  leftAxis: number | null;
  addition: number | null;
  pupillaryMm: number | null;
  notes: string | null;
}

export type VisionPayload = Omit<VisionPrescription, 'id'>;

export interface ContactLensCycle {
  id: string;
  startDate: string;
  replaceDays: number;
  replaceOn: string;
  brand: string | null;
  notes: string | null;
}

export type ContactLensPayload = Omit<ContactLensCycle, 'id' | 'replaceOn'>;

export interface UpcomingItem {
  kind: UpcomingKind;
  id: string;
  date: string;
  at: string | null;
  title: string;
  overdue: boolean;
}

export interface MedicalData {
  upcoming: UpcomingItem[];
  appointments: Appointment[];
  vaccines: Vaccine[];
  exams: MedicalExam[];
  illnesses: IllnessEpisode[];
  vision: VisionPrescription[];
  lenses: ContactLensCycle[];
}

export interface HealthProblem {
  id: string;
  kind: 'ALLERGY' | 'CONDITION' | 'INJURY';
  name: string;
  status: string;
  severity: string | null;
  since: string | null;
  resolvedAt: string | null;
  reaction: string | null;
  treatment: string | null;
  notes: string | null;
  diary: { id: string; at: string; day: string; kind: string; bodyArea: string | null; intensity: number | null; text: string | null }[];
  intensity: { day: string; value: number }[];
  exams: (Pick<MedicalExam, 'id' | 'status' | 'date' | 'scheduledAt' | 'kind' | 'title' | 'bodyPart' | 'findings' | 'summary' | 'hasPdf' | 'files'>)[];
  appointments: Pick<Appointment, 'id' | 'at' | 'specialty' | 'doctor' | 'reason' | 'notes'>[];
  illnesses: Pick<IllnessEpisode, 'id' | 'name' | 'startDate' | 'endDate'>[];
  medications: { id: string; name: string; startDate: string | null; endDate: string | null; active: boolean }[];
  files: HealthFile[];
  labs: { id: string; collectedAt: string; lab: string | null; results: number; outOfRange: number }[];
  documents: { id: string; date: string; kind: string; title: string; issuer: string | null; summary: string | null; hasFile: boolean }[];
}

import type { HealthDocumentKind } from '../../../../Hooks/Health/healthTypes';

export const DOCUMENT_KINDS: HealthDocumentKind[] = ['REPORT', 'PRESCRIPTION', 'CERTIFICATE', 'REFERRAL', 'INVOICE', 'OTHER'];

export const DOCUMENT_TABS = ['labs', 'imaging', 'others'] as const;

export type DocumentTab = (typeof DOCUMENT_TABS)[number];

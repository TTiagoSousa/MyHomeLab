const KIND_KEYS: Record<string, string> = {
  'application/vnd.google-apps.folder': 'folder',
  'application/vnd.google-apps.spreadsheet': 'sheet',
  'application/vnd.google-apps.document': 'doc',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'excel',
};

export const driveKindKey = (mimeType: string) => KIND_KEYS[mimeType] ?? 'file';

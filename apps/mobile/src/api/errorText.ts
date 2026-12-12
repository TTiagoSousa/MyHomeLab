import i18n from '../i18n';
import { ApiError, NETWORK_ERROR } from './client';

export const errorText = (error: unknown) => {
  if (error instanceof ApiError && error.status === NETWORK_ERROR) return i18n.t('error.network');
  if (error instanceof ApiError && error.message) return error.message;
  return i18n.t('error.generic');
};

export const chatErrorText = (error: unknown) => {
  if (error instanceof ApiError && error.code === 'CHAT_BUSY') return i18n.t('error.chatBusy');
  if (error instanceof ApiError && error.code === 'AI_KEY_MISSING') return i18n.t('error.keyMissing');
  if (error instanceof Error && error.message === 'AI_REPLY_TIMEOUT') return i18n.t('error.replyTimeout');
  return errorText(error);
};

export const isCutOff = (error: unknown) =>
  error instanceof ApiError && [NETWORK_ERROR, 502, 503, 504].includes(error.status);

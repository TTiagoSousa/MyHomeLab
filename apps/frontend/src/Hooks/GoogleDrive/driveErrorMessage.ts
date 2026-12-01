import i18n from "../../i18n";

interface Api_Error {
  message?: string;
  response?: { data?: { message?: string | string[] } };
}

export const driveErrorMessage = (error: unknown) => {
  const failure = error as Api_Error;
  const message = failure.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  return message || failure.message || i18n.t('common:errors.generic');
};

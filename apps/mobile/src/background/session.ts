import { setServerUrl } from '../api/client';
import { loadPrefs } from '../utils/prefs';

export const prepareSession = async () => {
  const prefs = await loadPrefs();
  if (!prefs.server || prefs.signedOut) return false;
  setServerUrl(prefs.server);
  return true;
};

import { Linking } from 'react-native';
import { useNotice } from '../context/NoticeContext';
import i18n from '../i18n';

export const useOpenLink = () => {
  const { notify } = useNotice();
  return (url: string) => {
    Linking.openURL(url).catch(() => notify(i18n.t('error.openLink'), 'error'));
  };
};

import type { TFunction } from 'i18next';
import type { App_Settings_Item } from './App_Settings_Menu';
import type { App_Linked_Panel } from './App_Linked_Cards';
import * as Icon from '../../../Imports/icons';

export type App_Settings_Panel = 'account' | 'location' | 'remove';

export type App_Panel = App_Settings_Panel | App_Linked_Panel;

interface App_Settings_Options {
  accountHint?: string;
  onReplace?: () => void;
  replaceHint?: string;
  location?: boolean;
  extra?: App_Settings_Item[];
}

export const appSettingsItems = (
  t: TFunction,
  open: (panel: App_Settings_Panel) => void,
  { accountHint, onReplace, replaceHint, location = true, extra = [] }: App_Settings_Options = {},
): App_Settings_Item[] => [
  {
    id: 'account',
    icon: Icon.Profile,
    name: t('addons:apps.appSettings.items.account.name'),
    hint: accountHint ?? t('addons:apps.appSettings.items.account.hint'),
    onSelect: () => open('account'),
  },
  ...(onReplace
    ? [
        {
          id: 'replace',
          icon: Icon.Refresh,
          name: t('addons:apps.appSettings.items.replace.name'),
          hint: replaceHint ?? t('addons:apps.appSettings.items.replace.hint'),
          onSelect: onReplace,
        },
      ]
    : []),
  ...(location
    ? [
        {
          id: 'location',
          icon: Icon.Server,
          name: t('addons:apps.appSettings.items.location.name'),
          hint: t('addons:apps.appSettings.items.location.hint'),
          onSelect: () => open('location'),
        },
      ]
    : []),
  ...extra,
  {
    id: 'remove',
    icon: Icon.Logout,
    name: t('addons:apps.appSettings.items.remove.name'),
    hint: t('addons:apps.appSettings.items.remove.hint'),
    danger: true,
    onSelect: () => open('remove'),
  },
];

export const appSettingsLink = (section: 'rules', t: TFunction, onSelect: () => void): App_Settings_Item => ({
  id: section,
  icon: Icon.Doc,
  name: t(`addons:apps.appSettings.items.${section}.name`),
  hint: t(`addons:apps.appSettings.items.${section}.hint`),
  onSelect,
});

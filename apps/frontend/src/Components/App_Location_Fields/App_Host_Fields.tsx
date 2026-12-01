import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConnectedAccounts } from '../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useCoolifyResources } from '../../Hooks/ConnectedAccount/useCoolifyResources';
import { accountLabel } from '../../Hooks/ConnectedAccount/accountLabel';
import Global_Dropdown from '../Inputs/Global_Dropdown/Global_Dropdown';

export interface App_Host_Value {
  hostAccountId: string;
  resourceUuid: string;
  resourceName: string;
}

interface App_Host_Fields_Props {
  accountId: string;
  value: App_Host_Value;
  onChange: (value: App_Host_Value) => void;
  className: string;
  fieldClassName: string;
  errorClassName: string;
}

const COOLIFY_MODE = 'coolify';

const App_Host_Fields = ({ accountId, value, onChange, className, fieldClassName, errorClassName }: App_Host_Fields_Props) => {
  const { t } = useTranslation('addons');
  const { connectedAccounts } = useConnectedAccounts('COOLIFY');
  const coolifyAccounts = connectedAccounts.filter((account) => account.id !== accountId);
  const [mode, setMode] = useState(value.hostAccountId ? COOLIFY_MODE : '');
  const usingCoolify = mode === COOLIFY_MODE;
  const { resources, loading, error } = useCoolifyResources(value.hostAccountId || null);

  const modeOptions = [
    { value: '', label: t('apps.account.location.installed.direct') },
    { value: COOLIFY_MODE, label: t('apps.account.location.installed.coolify') },
  ];
  const coolifyOptions = coolifyAccounts.map((account) => ({ value: account.id, label: account.displayName || account.appHost || accountLabel(account) }));
  const resourceOptions = [
    { value: '', label: loading ? t('apps.account.location.loadingResources') : t('apps.account.location.noResource') },
    ...resources.map((resource) => ({ value: resource.uuid, label: t(`apps.account.location.resourceKind.${resource.kind}`, { name: resource.name }) })),
    ...(value.resourceUuid && !loading && !resources.some((resource) => resource.uuid === value.resourceUuid)
      ? [{ value: value.resourceUuid, label: t('apps.account.location.resourceKind.unknown', { name: value.resourceName || value.resourceUuid }) }]
      : []),
  ];

  const changeMode = (next: string) => {
    setMode(next);
    onChange({ hostAccountId: next === COOLIFY_MODE ? (coolifyAccounts[0]?.id ?? '') : '', resourceUuid: '', resourceName: '' });
  };

  const pickResource = (uuid: string) =>
    onChange({ ...value, resourceUuid: uuid, resourceName: resources.find((resource) => resource.uuid === uuid)?.name ?? (uuid === value.resourceUuid ? value.resourceName : '') });

  return (
    <>
      <div className={className}>
        <div className={fieldClassName}>
          <label>{t('apps.account.location.installedIn')}</label>
          <Global_Dropdown value={mode} options={modeOptions} onChange={changeMode} searchable={false} />
        </div>
        {usingCoolify && coolifyAccounts.length > 0 && (
          <div className={fieldClassName}>
            <label>{t('apps.account.location.coolifyAccount')}</label>
            <Global_Dropdown
              value={value.hostAccountId}
              options={coolifyOptions}
              placeholder={t('apps.account.location.chooseCoolify')}
              onChange={(hostAccountId) => onChange({ hostAccountId, resourceUuid: '', resourceName: '' })}
              searchable={false}
            />
          </div>
        )}
        {usingCoolify && value.hostAccountId && (
          <div className={fieldClassName}>
            <label>{t('apps.account.location.resource')}</label>
            <Global_Dropdown value={value.resourceUuid} options={resourceOptions} onChange={pickResource} maxVisibleOptions={8} searchable={resources.length > 8} />
          </div>
        )}
      </div>
      {usingCoolify && coolifyAccounts.length === 0 && <p className={errorClassName}>{t('apps.account.location.noCoolify')}</p>}
      {usingCoolify && value.hostAccountId && error && <p className={errorClassName}>{error}</p>}
    </>
  );
};

export default App_Host_Fields;

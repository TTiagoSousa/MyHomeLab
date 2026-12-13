import { useTranslation } from 'react-i18next';
import { useClickHouseStatus } from '../../../Hooks/ConnectedAccount/useClickHouseStatus';
import { Account_Picker, Field } from './Workflow_Fields';

interface Clickhouse_Databases_Props {
  accountId: string | undefined;
  selected: string[];
  onChange: (databases: string[]) => void;
}

const Clickhouse_Databases = ({ accountId, selected, onChange }: Clickhouse_Databases_Props) => {
  const { t } = useTranslation('workflows');
  const { status, loading, error } = useClickHouseStatus(accountId);
  const names = Array.from(new Set([...(status?.databases ?? []), ...selected]));

  return (
    <Field label={t('panel.clickhouse.databases')} hint={error || (loading ? t('panel.clickhouse.loadingDatabases') : t('panel.clickhouse.databasesHint'))}>
      <Account_Picker key={`${accountId ?? ''}-${names.length}`} accounts={names.map((name) => ({ value: name, label: name }))} selected={selected} onChange={onChange} textKeys='panel.clickhouse.databasesPicker' />
    </Field>
  );
};

export default Clickhouse_Databases;

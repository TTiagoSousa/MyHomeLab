import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import * as Icon from '../../../Imports/icons';

export type Hosting_Filter = '' | 'selfHosted' | 'cloud' | 'both';
export type Connection_Filter = '' | 'connected' | 'notConnected';
export type Kind_Filter = '' | 'integrated' | 'custom';

const HOSTING_FILTERS: Hosting_Filter[] = ['selfHosted', 'cloud', 'both'];
const CONNECTION_FILTERS: Connection_Filter[] = ['connected', 'notConnected'];
const KIND_FILTERS: Kind_Filter[] = ['integrated', 'custom'];

interface Apps_Filters_Props {
  search: string;
  hosting: Hosting_Filter;
  connection: Connection_Filter;
  kind: Kind_Filter;
  onSearch: (value: string) => void;
  onHosting: (value: Hosting_Filter) => void;
  onConnection: (value: Connection_Filter) => void;
  onKind: (value: Kind_Filter) => void;
}

const Apps_Filters = ({ search, hosting, connection, kind, onSearch, onHosting, onConnection, onKind }: Apps_Filters_Props) => {
  const { t } = useTranslation('addons');

  const hostingOptions = [{ value: '', label: t('page.filters.allHosting') }, ...HOSTING_FILTERS.map((value) => ({ value, label: t(`page.filters.hosting.${value}`) }))];
  const connectionOptions = [
    { value: '', label: t('page.filters.allStates') },
    ...CONNECTION_FILTERS.map((value) => ({ value, label: t(`page.filters.connection.${value}`) })),
  ];

  const kindOptions = [{ value: '', label: t('page.filters.allKinds') }, ...KIND_FILTERS.map((value) => ({ value, label: t(`page.filters.kind.${value}`) }))];

  return (
    <div className='Apps_filters'>
      <label className='Apps_search'>
        <Icon.Search />
        <input type='search' value={search} placeholder={t('page.filters.search')} aria-label={t('page.filters.search')} onChange={(e) => onSearch(e.target.value)} />
      </label>
      <Global_Dropdown value={hosting} options={hostingOptions} onChange={(value) => onHosting(value as Hosting_Filter)} searchable={false} />
      <Global_Dropdown value={connection} options={connectionOptions} onChange={(value) => onConnection(value as Connection_Filter)} searchable={false} />
      <Global_Dropdown value={kind} options={kindOptions} onChange={(value) => onKind(value as Kind_Filter)} searchable={false} />
    </div>
  );
};

export default Apps_Filters;

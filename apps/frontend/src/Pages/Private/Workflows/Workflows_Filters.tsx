import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import * as Icon from '../../../Imports/icons';
import type { WorkflowTag } from '../../../Hooks/Workflows/workflowTypes';
import { FILTER_KEYS, HOW_FILTERS, STATE_FILTERS, type Filter_Key, type Workflow_Filters } from './workflowFilters';

interface Workflows_Filters_Props {
  filters: Workflow_Filters;
  search: string;
  projects: { id: string; name: string }[];
  tags: WorkflowTag[];
  apps: string[];
  onFilter: (key: Filter_Key, value: string) => void;
  onSearch: (value: string) => void;
  onClear: () => void;
  onManageTags: () => void;
}

const Workflows_Filters = ({ filters, search, projects, tags, apps, onFilter, onSearch, onClear, onManageTags }: Workflows_Filters_Props) => {
  const { t } = useTranslation('workflows');

  const options: Record<Filter_Key, { value: string; label: string }[]> = {
    project: [
      { value: '', label: t('filterBar.allProjects') },
      { value: 'none', label: t('filters.none') },
      ...projects.map((project) => ({ value: project.id, label: project.name })),
    ],
    tag: [{ value: '', label: t('filterBar.allTags') }, ...tags.map((tag) => ({ value: tag.id, label: tag.name }))],
    state: [{ value: '', label: t('filterBar.allStates') }, ...STATE_FILTERS.map((value) => ({ value, label: t(`state.${value}`) }))],
    how: [{ value: '', label: t('filterBar.allTriggers') }, ...HOW_FILTERS.map((value) => ({ value, label: t(`filterBar.how.${value}`) }))],
    app: [{ value: '', label: t('filterBar.allApps') }, ...apps.map((value) => ({ value, label: t(`types.${value}`, { defaultValue: value }) }))],
  };

  const active = FILTER_KEYS.some((key) => filters[key]) || Boolean(search);

  return (
    <div className='Workflows_Filters'>
      <label className='Workflows_Search'>
        <Icon.Search />
        <input type='search' value={search} placeholder={t('filterBar.search')} aria-label={t('filterBar.search')} onChange={(event) => onSearch(event.target.value)} />
      </label>
      {FILTER_KEYS.map((key) => (
        <Global_Dropdown
          key={key}
          value={filters[key]}
          options={options[key]}
          onChange={(value) => onFilter(key, value)}
          searchable={options[key].length > 8}
          maxVisibleOptions={8}
        />
      ))}
      <div className='Workflows_Filters_Actions'>
        <button type='button' className='Workflow_Ghost small' onClick={onManageTags}>
          {t('tags.manage')}
        </button>
        {active && (
          <button type='button' className='Workflow_Ghost small' onClick={onClear}>
            {t('filterBar.clear')}
          </button>
        )}
      </div>
    </div>
  );
};

export default Workflows_Filters;

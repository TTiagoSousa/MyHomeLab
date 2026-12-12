import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Server_Modal/Server_Modal.scss';
import '../Schedule_Modal/Schedule_Modal.scss';
import './Workflow_Tags_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import Confirm_Button from '../../Buttons/Confirm_Button/Confirm_Button';
import Modal_Shell from '../Modal_Shell/Modal_Shell';
import Tag_Icon from '../../Tag_Icon/Tag_Icon';
import * as Icon from '../../../Imports/icons';
import { DEFAULT_TAG_ICON, TAG_ICON_NAMES } from '../../Tag_Icon/tagIcons';
import type { WorkflowTag, WorkflowTagPayload } from '../../../Hooks/Workflows/workflowTypes';

interface Workflow_Tags_Modal_Props {
  tags: WorkflowTag[];
  saving: boolean;
  onSave: (payload: WorkflowTagPayload, id?: string) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onClose: () => void;
}

const Workflow_Tags_Modal = ({ tags, saving, onSave, onDelete, onClose }: Workflow_Tags_Modal_Props) => {
  const { t } = useTranslation('workflows');
  const [editingId, setEditingId] = useState('');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState(DEFAULT_TAG_ICON);
  const [iconSearch, setIconSearch] = useState('');
  const [error, setError] = useState('');

  const needle = iconSearch.trim().toLowerCase();
  const icons = TAG_ICON_NAMES.filter((item) => !needle || item.includes(needle));
  const canSave = !saving && name.trim().length > 0;

  const startNew = () => {
    setEditingId('');
    setName('');
    setIcon(DEFAULT_TAG_ICON);
    setError('');
  };

  const edit = (tag: WorkflowTag) => {
    setEditingId(tag.id);
    setName(tag.name);
    setIcon(tag.icon);
    setError('');
  };

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave({ name: name.trim(), icon }, editingId || undefined);
    if (failure) setError(failure);
    else startNew();
  };

  const handleDelete = async () => {
    const failure = await onDelete(editingId);
    if (failure) setError(failure);
    else startNew();
  };

  return (
    <Modal_Shell overlayClassName='Server_Modal_Overlay' className='Server_Modal Schedule_Modal Workflow_Tags_Modal' onClose={onClose} busy={saving} label={t('tags.title')}>
      <div className='Server_Modal_Head'>
        <span className='Server_Modal_Mark'>
          <Tag_Icon name='tag' size={16} />
        </span>
        <div>
          <span className='Server_Modal_Title'>{t('tags.title')}</span>
          <span className='Server_Modal_Kind'>{t('tags.kind')}</span>
        </div>
      </div>

      <div className='Workflow_Tags_List'>
        <button type='button' className={!editingId ? 'active' : ''} aria-pressed={!editingId} onClick={startNew}>
          <Icon.Plus />
          <span>{t('tags.new')}</span>
        </button>
        {tags.map((tag) => (
          <button key={tag.id} type='button' className={editingId === tag.id ? 'active' : ''} aria-pressed={editingId === tag.id} onClick={() => edit(tag)}>
            <Tag_Icon name={tag.icon} />
            <span>{tag.name}</span>
          </button>
        ))}
      </div>

      <div className='Server_Modal_Field'>
        <label htmlFor='workflow-tag-name'>{t('tags.name')}</label>
        <Global_Input
          id='workflow-tag-name'
          autoComplete='off'
          value={name}
          maxLength={40}
          placeholder={t('tags.namePlaceholder')}
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <div className='Server_Modal_Field Workflow_Tags_Icons_Field'>
        <label htmlFor='workflow-tag-icon-search'>{t('tags.icon')}</label>
        <Global_Input
          id='workflow-tag-icon-search'
          autoComplete='off'
          value={iconSearch}
          placeholder={t('tags.iconSearch')}
          onChange={(event) => setIconSearch(event.target.value)}
        />
        <div className='Workflow_Tags_Icons' role='listbox' aria-label={t('tags.icon')}>
          {icons.map((item) => (
            <button key={item} type='button' role='option' aria-selected={icon === item} aria-label={item} title={item} className={icon === item ? 'active' : ''} onClick={() => setIcon(item)}>
              <Tag_Icon name={item} size={18} />
            </button>
          ))}
          {icons.length === 0 && <span className='Server_Modal_Hint'>{t('tags.noIcons')}</span>}
        </div>
      </div>

      {error && <p className='Server_Modal_Error'>{error}</p>}

      <div className='Server_Modal_Actions'>
        {editingId && (
          <Confirm_Button className='Cancel_Button Workflow_Tags_Delete' label={t('tags.delete')} confirmLabel={t('tags.confirmDelete')} disabled={saving} onConfirm={() => void handleDelete()} />
        )}
        <button type='button' className='Cancel_Button' onClick={onClose} disabled={saving}>
          {t('actions.close')}
        </button>
        <button type='button' className='Save_Button' onClick={() => void handleSave()} disabled={!canSave}>
          {saving ? t('actions.saving') : editingId ? t('actions.save') : t('tags.create')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Workflow_Tags_Modal;

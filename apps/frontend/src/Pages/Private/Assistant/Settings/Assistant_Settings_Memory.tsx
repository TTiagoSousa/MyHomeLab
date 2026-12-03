import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import { useUserMemory, type Memory_Kind, type User_Memory } from '../../../../Hooks/Agent/useUserMemory';
import { dateLocale } from '../../../../i18n';
import '../../Settings/Settings_Cards.scss';
import './Assistant_Settings_Memory.scss';

const KINDS: Memory_Kind[] = ['STYLE', 'ABOUT'];

const Assistant_Settings_Memory = () => {
  const { t } = useTranslation('assistant');
  const navigate = useNavigate();
  const { enabled, memories, notes, loading, saving, error, addMemory, updateMemory, deleteMemory, clearMemory, setMemoryEnabled } =
    useUserMemory();
  const [kind, setKind] = useState<Memory_Kind>('ABOUT');
  const [text, setText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const handleAdd = async () => {
    if (await addMemory(kind, text.trim())) setText('');
  };

  const startEdit = (memory: User_Memory) => {
    setEditingId(memory.id);
    setEditText(memory.text);
    setConfirmingId(null);
  };

  const handleUpdate = async (id: string) => {
    if (await updateMemory(id, editText.trim())) setEditingId(null);
  };

  const handleClear = async () => {
    if (await clearMemory()) setConfirmingClear(false);
  };

  const renderMemory = (memory: User_Memory) => (
    <div key={memory.id} className='Settings_card'>
      {editingId === memory.id ? (
        <form
          className='Assistant_Settings_Memory_edit'
          onSubmit={(event) => {
            event.preventDefault();
            if (editText.trim() && !saving) void handleUpdate(memory.id);
          }}
        >
          <Global_Input
            id={`memory-edit-${memory.id}`}
            value={editText}
            maxLength={240}
            onChange={(event) => setEditText(event.target.value)}
          />
          <div className='Settings_card_actions'>
            <button type='button' onClick={() => setEditingId(null)} disabled={saving}>
              {t('common:actions.cancel')}
            </button>
            <button type='submit' className='primary' disabled={saving || !editText.trim()}>
              {t('settings.memory.save')}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className='Settings_card_text'>
            <span className='Assistant_Settings_Memory_text'>{memory.text}</span>
            <span className='Settings_card_detail'>
              {t(memory.source === 'user' ? 'settings.memory.byYou' : 'settings.memory.learned', {
                date: new Date(memory.updatedAt).toLocaleDateString(dateLocale()),
              })}
            </span>
          </div>
          <div className='Settings_card_actions'>
            {confirmingId === memory.id ? (
              <>
                <button type='button' onClick={() => setConfirmingId(null)} disabled={saving}>
                  {t('common:actions.cancel')}
                </button>
                <button type='button' className='danger confirm' onClick={() => void deleteMemory(memory.id)} disabled={saving}>
                  {t('settings.memory.confirmForget')}
                </button>
              </>
            ) : (
              <>
                <button type='button' onClick={() => startEdit(memory)} disabled={saving}>
                  {t('settings.memory.edit')}
                </button>
                <button type='button' className='danger' onClick={() => setConfirmingId(memory.id)} disabled={saving}>
                  {t('settings.memory.forget')}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className='Settings_section Settings_cards Assistant_Settings_Memory'>
      <div className='Settings_cards_head'>
        <div>
          <div className='Settings_section_title'>{t('settings.memory.title')}</div>
          <p className='Settings_section_description'>{t('settings.memory.description')}</p>
        </div>
        <button
          type='button'
          className={`Assistant_Settings_Memory_switch${enabled ? ' active' : ''}`}
          aria-pressed={enabled}
          disabled={loading || saving}
          onClick={() => void setMemoryEnabled(!enabled)}
        >
          {enabled ? t('settings.memory.on') : t('settings.memory.off')}
        </button>
      </div>

      {!enabled && <p className='Settings_cards_empty'>{t('settings.memory.offHint')}</p>}

      <form
        className='Assistant_Settings_Memory_add'
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim().length > 1 && !saving) void handleAdd();
        }}
      >
        <div className='Assistant_Settings_Memory_kinds'>
          {KINDS.map((option) => (
            <button
              key={option}
              type='button'
              className={kind === option ? 'active' : ''}
              aria-pressed={kind === option}
              onClick={() => setKind(option)}
            >
              {t(`settings.memory.kinds.${option}`)}
            </button>
          ))}
        </div>
        <Global_Input
          id='memory-add'
          value={text}
          maxLength={240}
          placeholder={t('settings.memory.placeholder')}
          onChange={(event) => setText(event.target.value)}
        />
        <button type='submit' className='Assistant_Settings_Memory_submit' disabled={saving || text.trim().length < 2}>
          {t('settings.memory.add')}
        </button>
      </form>

      {error && <p className='Settings_card_detail error' role='alert'>{error}</p>}

      {!loading && !memories.length && <p className='Settings_cards_empty'>{t('settings.memory.empty')}</p>}

      {KINDS.map((group) => {
        const items = memories.filter((memory) => memory.kind === group);
        if (!items.length) return null;
        return (
          <div key={group} className='Assistant_Settings_Memory_group'>
            <span className='Assistant_Settings_Memory_group_title'>{t(`settings.memory.kinds.${group}`)}</span>
            <div className='Settings_cards_list'>{items.map(renderMemory)}</div>
          </div>
        );
      })}

      {memories.length > 0 && (
        <div className='Assistant_Settings_Memory_clear'>
          {confirmingClear ? (
            <>
              <span className='Settings_card_detail error'>{t('settings.memory.clearHint', { count: memories.length })}</span>
              <div className='Settings_card_actions'>
                <button type='button' onClick={() => setConfirmingClear(false)} disabled={saving}>
                  {t('common:actions.cancel')}
                </button>
                <button type='button' className='danger confirm' onClick={() => void handleClear()} disabled={saving}>
                  {t('settings.memory.confirmClear')}
                </button>
              </div>
            </>
          ) : (
            <div className='Settings_card_actions'>
              <button type='button' className='danger' onClick={() => setConfirmingClear(true)} disabled={saving}>
                {t('settings.memory.clear')}
              </button>
            </div>
          )}
        </div>
      )}

      <div className='Assistant_Settings_Memory_group'>
        <span className='Assistant_Settings_Memory_group_title'>{t('settings.memory.notesTitle')}</span>
        <p className='Settings_section_description'>{t('settings.memory.notesDescription')}</p>
        {!loading && !notes.length && <p className='Settings_cards_empty'>{t('settings.memory.notesEmpty')}</p>}
        {notes.length > 0 && (
          <div className='Settings_cards_list'>
            {notes.map((note) => (
              <div key={note.id} className='Settings_card'>
                <div className='Settings_card_text'>
                  <span className='Settings_card_name'>{note.title}</span>
                  {note.summary && <span className='Settings_card_detail'>{note.summary}</span>}
                  <span className='Settings_card_detail'>
                    {t('settings.memory.noteUpdated', { date: new Date(note.updatedAt).toLocaleDateString(dateLocale()) })}
                  </span>
                </div>
                <div className='Settings_card_actions'>
                  <button type='button' onClick={() => navigate(`/MyHomeLab/Docs/${note.id}`)}>
                    {t('settings.memory.openNote')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Assistant_Settings_Memory;

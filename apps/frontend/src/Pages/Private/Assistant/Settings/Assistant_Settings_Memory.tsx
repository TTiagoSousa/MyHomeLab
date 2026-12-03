import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import * as Icon from '../../../../Imports/icons';
import { useUserMemory, type Memory_Kind, type User_Memory } from '../../../../Hooks/Agent/useUserMemory';
import { dateLocale } from '../../../../i18n';
import '../../Settings/Settings_Cards.scss';
import './Assistant_Settings_Memory.scss';

const KINDS: Memory_Kind[] = ['STYLE', 'ABOUT'];

const formatDate = (date: string) =>
  new Date(date).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });

const Assistant_Settings_Memory = () => {
  const { t } = useTranslation('assistant');
  const navigate = useNavigate();
  const {
    enabled,
    memories,
    notes,
    tidiedAt,
    tidyNote,
    loading,
    saving,
    error,
    addMemory,
    updateMemory,
    deleteMemory,
    clearMemory,
    setMemoryEnabled,
  } = useUserMemory();
  const [kind, setKind] = useState<Memory_Kind>('ABOUT');
  const [text, setText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const lastLearned = memories.reduce<string | null>(
    (latest, memory) => (!latest || memory.updatedAt > latest ? memory.updatedAt : latest),
    null,
  );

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
    <li key={memory.id} className='Memory_row'>
      {editingId === memory.id ? (
        <form
          className='Memory_row_edit'
          onSubmit={(event) => {
            event.preventDefault();
            if (editText.trim() && !saving) void handleUpdate(memory.id);
          }}
        >
          <Global_Input id={`memory-edit-${memory.id}`} value={editText} maxLength={240} onChange={(event) => setEditText(event.target.value)} />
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
          <div className='Memory_row_text'>
            <span>{memory.text}</span>
            <span className='Memory_row_meta'>
              <span className={`Memory_source ${memory.source}`}>{t(`settings.memory.sources.${memory.source}`)}</span>
              <span>· {formatDate(memory.updatedAt)}</span>
              {memory.conversationId && (
                <button type='button' className='Memory_link' onClick={() => navigate(`/MyHomeLab/Assistant?c=${memory.conversationId}`)}>
                  · {t('settings.memory.viewConversation')}
                </button>
              )}
            </span>
          </div>
          <div className='Memory_row_actions'>
            {confirmingId === memory.id ? (
              <div className='Settings_card_actions'>
                <button type='button' onClick={() => setConfirmingId(null)} disabled={saving}>
                  {t('common:actions.cancel')}
                </button>
                <button type='button' className='danger confirm' onClick={() => void deleteMemory(memory.id)} disabled={saving}>
                  {t('settings.memory.confirmForget')}
                </button>
              </div>
            ) : (
              <>
                <button type='button' className='Memory_icon' title={t('settings.memory.edit')} aria-label={t('settings.memory.edit')} onClick={() => startEdit(memory)} disabled={saving}>
                  <Icon.Pencil />
                </button>
                <button
                  type='button'
                  className='Memory_icon danger'
                  title={t('settings.memory.forget')}
                  aria-label={t('settings.memory.forget')}
                  onClick={() => setConfirmingId(memory.id)}
                  disabled={saving}
                >
                  <Icon.Close />
                </button>
              </>
            )}
          </div>
        </>
      )}
    </li>
  );

  return (
    <div className='Assistant_Settings_Memory'>
      <section className='Settings_section Settings_cards Memory_panel'>
        <div className='Memory_head'>
          <div>
            <div className='Settings_section_title'>{t('settings.memory.title')}</div>
            <p className='Settings_section_description'>{t('settings.memory.description')}</p>
          </div>
          <button
            type='button'
            role='switch'
            aria-checked={enabled}
            className={`Memory_switch${enabled ? ' on' : ''}`}
            disabled={loading || saving}
            onClick={() => void setMemoryEnabled(!enabled)}
          >
            <span className='Memory_switch_track'>
              <span className='Memory_switch_thumb' />
            </span>
            {enabled ? t('settings.memory.on') : t('settings.memory.off')}
          </button>
        </div>

        {!enabled && <p className='Memory_off'>{t('settings.memory.offHint')}</p>}

        {!loading && memories.length > 0 && (
          <p className='Memory_summary'>
            {t('settings.memory.count', { count: memories.length })}
            {lastLearned && ` · ${t('settings.memory.lastChange', { date: formatDate(lastLearned) })}`}
          </p>
        )}

        {error && (
          <p className='Settings_card_detail error' role='alert'>
            {error}
          </p>
        )}

        {!loading && !memories.length && (
          <div className='Memory_empty'>
            <strong>{t('settings.memory.emptyTitle')}</strong>
            <span>{t('settings.memory.emptyHint')}</span>
            <ul>
              <li>{t('settings.memory.emptyExampleStyle')}</li>
              <li>{t('settings.memory.emptyExampleAbout')}</li>
            </ul>
          </div>
        )}

        {KINDS.map((group) => {
          const items = memories.filter((memory) => memory.kind === group);
          if (!items.length) return null;
          return (
            <div key={group} className='Memory_group'>
              <div className='Memory_group_title'>
                <span>{t(`settings.memory.kinds.${group}`)}</span>
                <span>{items.length}</span>
              </div>
              <ul className='Memory_list'>{items.map(renderMemory)}</ul>
            </div>
          );
        })}

        <form
          className='Memory_teach'
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim().length > 1 && !saving) void handleAdd();
          }}
        >
          <span className='Memory_teach_title'>
            <Icon.Plus />
            {t('settings.memory.teachTitle')}
          </span>
          <div className='Memory_teach_row'>
            <div className='Memory_kinds' role='radiogroup'>
              {KINDS.map((option) => (
                <button key={option} type='button' role='radio' className={kind === option ? 'active' : ''} aria-checked={kind === option} onClick={() => setKind(option)}>
                  {t(`settings.memory.kinds.${option}`)}
                </button>
              ))}
            </div>
            <Global_Input
              id='memory-add'
              value={text}
              maxLength={240}
              placeholder={t(kind === 'STYLE' ? 'settings.memory.placeholderStyle' : 'settings.memory.placeholderAbout')}
              onChange={(event) => setText(event.target.value)}
            />
            <button type='submit' className='Memory_submit' disabled={saving || text.trim().length < 2}>
              {t('settings.memory.add')}
            </button>
          </div>
        </form>

        <div className='Memory_footer'>
          <span className='Memory_footer_hint'>
            {t('settings.memory.howItLearns')}
            {tidiedAt &&
              ` ${
                tidyNote && (tidyNote.saved.length || tidyNote.forgotten.length)
                  ? t('settings.memory.tidied', { date: formatDate(tidiedAt), saved: tidyNote.saved.length, forgotten: tidyNote.forgotten.length })
                  : t('settings.memory.tidiedNothing', { date: formatDate(tidiedAt) })
              }`}
          </span>
          {memories.length > 0 && (
            <div className='Settings_card_actions'>
              {confirmingClear ? (
                <>
                  <span className='Settings_card_detail error'>{t('settings.memory.clearHint', { count: memories.length })}</span>
                  <button type='button' onClick={() => setConfirmingClear(false)} disabled={saving}>
                    {t('common:actions.cancel')}
                  </button>
                  <button type='button' className='danger confirm' onClick={() => void handleClear()} disabled={saving}>
                    {t('settings.memory.confirmClear')}
                  </button>
                </>
              ) : (
                <button type='button' className='danger' onClick={() => setConfirmingClear(true)} disabled={saving}>
                  {t('settings.memory.clear')}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <section className='Settings_section Settings_cards Memory_panel'>
        <div>
          <div className='Settings_section_title'>{t('settings.memory.notesTitle')}</div>
          <p className='Settings_section_description'>{t('settings.memory.notesDescription')}</p>
        </div>
        {!loading && !notes.length && <p className='Settings_cards_empty'>{t('settings.memory.notesEmpty')}</p>}
        {notes.length > 0 && (
          <ul className='Memory_list'>
            {notes.map((note) => (
              <li key={note.id} className='Memory_row'>
                <div className='Memory_row_text'>
                  <span>{note.title}</span>
                  <span className='Memory_row_meta'>
                    {note.summary ? `${note.summary} · ` : ''}
                    {t('settings.memory.noteUpdated', { date: formatDate(note.updatedAt) })}
                  </span>
                </div>
                <div className='Settings_card_actions'>
                  <button type='button' onClick={() => navigate(`/MyHomeLab/Docs/${note.id}`)}>
                    {t('settings.memory.openNote')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default Assistant_Settings_Memory;

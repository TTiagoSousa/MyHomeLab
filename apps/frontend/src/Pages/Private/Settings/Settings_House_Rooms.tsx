import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import type { House, House_Room } from '../../../Hooks/Settings/useHouses';

interface Settings_House_Rooms_Props {
  house: House;
  saving: boolean;
  onCreate: (name: string) => Promise<boolean>;
  onRename: (roomId: string, name: string) => Promise<boolean>;
  onDelete: (roomId: string) => Promise<boolean>;
}

const Settings_House_Rooms = ({ house, saving, onCreate, onRename, onDelete }: Settings_House_Rooms_Props) => {
  const { t } = useTranslation('settings');
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const handleCreate = async () => {
    if (await onCreate(name.trim())) setName('');
  };

  const startEdit = (room: House_Room) => {
    setEditingId(room.id);
    setEditName(room.name);
  };

  const handleRename = async (roomId: string) => {
    if (await onRename(roomId, editName.trim())) setEditingId(null);
  };

  const roomCounts = (room: House_Room) =>
    t('houses.counts', {
      servers: t('houses.servers', { count: room.serverCount }),
      routers: t('houses.routers', { count: room.routerCount }),
    });

  return (
    <div className='Settings_house_rooms'>
      <span className='Settings_house_rooms_title'>{t('houses.rooms.title')}</span>

      <ul className='Settings_house_rooms_list'>
        {house.rooms.map((room) =>
          editingId === room.id ? (
            <li key={room.id}>
              <form
                className='Settings_house_room_edit'
                onSubmit={(event) => {
                  event.preventDefault();
                  if (editName.trim() && !saving) void handleRename(room.id);
                }}
              >
                <Global_Input
                  id={`settings-room-name-${room.id}`}
                  value={editName}
                  ariaLabel={t('houses.rooms.title')}
                  maxLength={60}
                  onChange={(event) => setEditName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setEditingId(null);
                  }}
                />
                <button type='submit' disabled={saving || !editName.trim()}>{t('houses.save')}</button>
                <button type='button' onClick={() => setEditingId(null)} disabled={saving}>{t('common:actions.cancel')}</button>
              </form>
            </li>
          ) : (
            <li key={room.id} className='Settings_house_room'>
              <button type='button' className='Settings_house_room_name' title={roomCounts(room)} onClick={() => startEdit(room)} disabled={saving}>
                {room.name}
              </button>
              <button
                type='button'
                className='Settings_house_room_remove'
                aria-label={t('houses.rooms.remove', { name: room.name })}
                title={t('houses.rooms.removeHint')}
                onClick={() => void onDelete(room.id)}
                disabled={saving}
              >
                ×
              </button>
            </li>
          ),
        )}
        {!house.rooms.length && <li className='Settings_house_rooms_empty'>{t('houses.rooms.empty')}</li>}
      </ul>

      <form
        className='Settings_house_room_add'
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() && !saving) void handleCreate();
        }}
      >
        <Global_Input
          id={`settings-room-new-${house.id}`}
          value={name}
          maxLength={60}
          placeholder={t('houses.rooms.placeholder')}
          onChange={(event) => setName(event.target.value)}
        />
        <button type='submit' disabled={saving || !name.trim()}>{t('houses.rooms.add')}</button>
      </form>
    </div>
  );
};

export default Settings_House_Rooms;

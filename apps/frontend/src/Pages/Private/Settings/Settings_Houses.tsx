import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import { useHouses, type House } from '../../../Hooks/Settings/useHouses';
import Settings_House_Rooms from './Settings_House_Rooms';
import './Settings_Cards.scss';
import './Settings_Houses.scss';

const Settings_Houses = () => {
  const { t } = useTranslation('settings');
  const { houses, loading, saving, error, createHouse, updateHouse, deleteHouse, createRoom, renameRoom, deleteRoom } = useHouses();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const handleCreate = async () => {
    const created = await createHouse({ name: name.trim(), address: address.trim() || null });
    if (!created) return;
    setName('');
    setAddress('');
  };

  const startEdit = (house: House) => {
    setEditingId(house.id);
    setEditName(house.name);
    setEditAddress(house.address ?? '');
    setConfirmingId(null);
  };

  const handleUpdate = async (id: string) => {
    const updated = await updateHouse(id, { name: editName.trim(), address: editAddress.trim() || null });
    if (updated) setEditingId(null);
  };

  const counts = (house: House) =>
    t('houses.counts', {
      servers: t('houses.servers', { count: house.serverCount }),
      routers: t('houses.routers', { count: house.routerCount }),
    });

  return (
    <div className='Settings_section Settings_cards Settings_houses'>
      <div className='Settings_section_title'>{t('houses.title')}</div>
      <p className='Settings_section_description'>{t('houses.description')}</p>

      <form
        className='Settings_houses_form'
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() && !saving) void handleCreate();
        }}
      >
        <Global_Input
          id='settings-house-name'
          value={name}
          maxLength={80}
          placeholder={t('houses.namePlaceholder')}
          onChange={(event) => setName(event.target.value)}
        />
        <Global_Input
          id='settings-house-address'
          value={address}
          maxLength={200}
          placeholder={t('houses.addressPlaceholder')}
          onChange={(event) => setAddress(event.target.value)}
        />
        <button type='submit' className='Settings_houses_add' disabled={saving || !name.trim()}>
          {t('houses.add')}
        </button>
      </form>

      {error && <p className='Settings_weather_error' role='alert'>{error}</p>}

      {!loading && !houses.length && <p className='Settings_cards_empty'>{t('houses.empty')}</p>}

      {houses.length > 0 && (
        <div className='Settings_cards_list'>
          {houses.map((house) => (
            <div key={house.id} className='Settings_card'>
              <span className='Settings_card_mark'>{house.name.charAt(0).toUpperCase()}</span>

              {editingId === house.id ? (
                <form
                  className='Settings_houses_edit'
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (editName.trim() && !saving) void handleUpdate(house.id);
                  }}
                >
                  <Global_Input
                    id={`settings-house-name-${house.id}`}
                    value={editName}
                    maxLength={80}
                    placeholder={t('houses.namePlaceholder')}
                    onChange={(event) => setEditName(event.target.value)}
                  />
                  <Global_Input
                    id={`settings-house-address-${house.id}`}
                    value={editAddress}
                    maxLength={200}
                    placeholder={t('houses.addressPlaceholder')}
                    onChange={(event) => setEditAddress(event.target.value)}
                  />
                  <div className='Settings_card_actions'>
                    <button type='button' onClick={() => setEditingId(null)} disabled={saving}>
                      {t('common:actions.cancel')}
                    </button>
                    <button type='submit' className='primary' disabled={saving || !editName.trim()}>
                      {t('houses.save')}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className='Settings_card_text'>
                    <span className='Settings_card_name'>{house.name}</span>
                    {house.address && <span className='Settings_card_detail'>{house.address}</span>}
                    <span className='Settings_card_detail'>{counts(house)}</span>
                    {confirmingId === house.id && <span className='Settings_card_detail error'>{t('houses.removeHint')}</span>}
                  </div>
                  <div className='Settings_card_actions'>
                    {confirmingId === house.id ? (
                      <>
                        <button type='button' onClick={() => setConfirmingId(null)} disabled={saving}>
                          {t('common:actions.cancel')}
                        </button>
                        <button type='button' className='danger confirm' onClick={() => void deleteHouse(house.id)} disabled={saving}>
                          {t('houses.confirmRemove')}
                        </button>
                      </>
                    ) : (
                      <>
                        <button type='button' onClick={() => startEdit(house)} disabled={saving}>
                          {t('houses.edit')}
                        </button>
                        <button type='button' className='danger' onClick={() => setConfirmingId(house.id)} disabled={saving}>
                          {t('houses.remove')}
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}

              <Settings_House_Rooms
                house={house}
                saving={saving}
                onCreate={(roomName) => createRoom(house.id, roomName)}
                onRename={(roomId, roomName) => renameRoom(house.id, roomId, roomName)}
                onDelete={(roomId) => deleteRoom(house.id, roomId)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Settings_Houses;

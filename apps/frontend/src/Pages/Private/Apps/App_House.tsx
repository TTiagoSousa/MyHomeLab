import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { roomsOf, useHouses } from '../../../Hooks/Settings/useHouses';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';

interface App_House_Props {
  account: ConnectedAccount;
  onSaved: () => void;
}

const App_House = ({ account, onSaved }: App_House_Props) => {
  const { t } = useTranslation('addons');
  const { houses } = useHouses();
  const { updateLocation, loading: saving } = useConnectedAccount();
  const [houseId, setHouseId] = useState(account.houseId ?? '');
  const [roomId, setRoomId] = useState(account.roomId ?? '');
  const rooms = roomsOf(houses, houseId);

  const options = [{ value: '', label: t('apps.account.location.noHouse') }, ...houses.map((house) => ({ value: house.id, label: house.name }))];

  const save = async (nextHouseId: string) => {
    const previous = { houseId, roomId };
    setHouseId(nextHouseId);
    setRoomId('');
    const success = await updateLocation(account.id, { houseId: nextHouseId || null, roomId: null });
    if (success) onSaved();
    else {
      setHouseId(previous.houseId);
      setRoomId(previous.roomId);
    }
  };

  const saveRoom = async (nextRoomId: string) => {
    const previous = roomId;
    setRoomId(nextRoomId);
    const success = await updateLocation(account.id, { roomId: nextRoomId || null });
    if (success) onSaved();
    else setRoomId(previous);
  };

  return (
    <div className='Apps_location' id='app-house'>
      <span className='Apps_commands_title'>{t('apps.account.location.house')}</span>
      <div className='Apps_inline_fields'>
        <div className='Apps_inline_field'>
          <Global_Dropdown value={houseId} options={options} onChange={(value) => void save(value)} disabled={saving} searchable={false} />
        </div>
        {rooms.length > 0 && (
          <div className='Apps_inline_field'>
            <Global_Dropdown
              value={roomId}
              options={[{ value: '', label: t('apps.account.location.noRoom') }, ...rooms.map((room) => ({ value: room.id, label: room.name }))]}
              onChange={(value) => void saveRoom(value)}
              disabled={saving}
              searchable={false}
            />
          </div>
        )}
      </div>
      <p className='Apps_section_note'>{t('apps.account.location.houseHint')}</p>
    </div>
  );
};

export default App_House;

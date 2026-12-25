import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../Inputs/Global_Dropdown/Global_Dropdown';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { roomsOf, useHouses } from '../../../Hooks/Settings/useHouses';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Zigbee_Dongle_Account_Modal_Props {
  onClose: () => void;
  onSaved: () => void;
  initialName?: string;
  initialUrl?: string;
  initialHouseId?: string;
  initialRoomId?: string;
}

const Zigbee_Dongle_Account_Modal = ({ onClose, onSaved, initialName = '', initialUrl = '', initialHouseId = '', initialRoomId = '' }: Zigbee_Dongle_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const [displayName, setDisplayName] = useState(initialName);
  const [baseUrl, setBaseUrl] = useState(initialUrl);
  const [password, setPassword] = useState('');
  const [houseId, setHouseId] = useState(initialHouseId);
  const [roomId, setRoomId] = useState(initialRoomId);
  const { houses } = useHouses();
  const rooms = roomsOf(houses, houseId);
  const { createZigbeeDongleAccount, loading } = useConnectedAccount();

  const houseOptions = [{ value: '', label: t('apps.account.location.noHouse') }, ...houses.map((house) => ({ value: house.id, label: house.name }))];

  const canSave = baseUrl.trim().length > 0;

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createZigbeeDongleAccount({
      displayName: displayName.trim() || undefined,
      baseUrl: baseUrl.trim(),
      password: password || undefined,
      houseId: houseId || undefined,
      roomId: houseId && roomId ? roomId : undefined,
    });
    if (success) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Forgejo_Account_Modal_Overlay' className='Forgejo_Account_Modal' onClose={onClose}>
      <span className='Forgejo_Account_Modal_Title'>{t('zigbeeDongleModal.title')}</span>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('zigbeeDongleModal.name')}</label>
        <Global_Input id='zigbee-dongle-account-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('zigbeeDongleModal.namePlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('zigbeeDongleModal.url')}</label>
        <Global_Input id='zigbee-dongle-account-url' value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={t('zigbeeDongleModal.urlPlaceholder')} />
        <span className='Forgejo_Account_Modal_Hint'>{t('zigbeeDongleModal.urlHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('zigbeeDongleModal.password')}</label>
        <Global_Input id='zigbee-dongle-account-password' type='password' value={password} onChange={(e) => setPassword(e.target.value)} autoComplete='new-password' />
        <span className='Forgejo_Account_Modal_Hint'>{t('zigbeeDongleModal.passwordHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('apps.account.location.house')}</label>
        <Global_Dropdown
          value={houseId}
          options={houseOptions}
          onChange={(value) => {
            setHouseId(value);
            setRoomId('');
          }}
          searchable={false}
        />
        <span className='Forgejo_Account_Modal_Hint'>{t('zigbeeDongleModal.houseHint')}</span>
      </div>

      {rooms.length > 0 && (
        <div className='Forgejo_Account_Modal_Field'>
          <label>{t('apps.account.location.room')}</label>
          <Global_Dropdown
            value={roomId}
            options={[{ value: '', label: t('apps.account.location.noRoom') }, ...rooms.map((room) => ({ value: room.id, label: room.name }))]}
            onChange={setRoomId}
            searchable={false}
          />
        </div>
      )}

      <div className='Forgejo_Account_Modal_Actions'>
        <button className='Cancel_Button' onClick={onClose} disabled={loading}>
          {t('common:actions.cancel')}
        </button>
        <button className='Save_Button' onClick={handleSave} disabled={loading || !canSave}>
          {t('zigbeeDongleModal.connect')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Zigbee_Dongle_Account_Modal;

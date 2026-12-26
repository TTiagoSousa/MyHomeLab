import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../Inputs/Global_Dropdown/Global_Dropdown';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { roomsOf, useHouses } from '../../../Hooks/Settings/useHouses';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

const NETBIRD_CLOUD_URL = 'https://api.netbird.io';

interface Netbird_Account_Modal_Props {
  onClose: () => void;
  onSaved: () => void;
  initialName?: string;
  initialUrl?: string;
  initialHouseId?: string;
  initialRoomId?: string;
}

const Netbird_Account_Modal = ({ onClose, onSaved, initialName = '', initialUrl = NETBIRD_CLOUD_URL, initialHouseId = '', initialRoomId = '' }: Netbird_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const [displayName, setDisplayName] = useState(initialName);
  const [baseUrl, setBaseUrl] = useState(initialUrl || NETBIRD_CLOUD_URL);
  const [token, setToken] = useState('');
  const [houseId, setHouseId] = useState(initialHouseId);
  const [roomId, setRoomId] = useState(initialRoomId);
  const { houses } = useHouses();
  const rooms = roomsOf(houses, houseId);
  const { createNetbirdAccount, loading } = useConnectedAccount();

  const houseOptions = [{ value: '', label: t('apps.account.location.noHouse') }, ...houses.map((house) => ({ value: house.id, label: house.name }))];

  const canSave = token.trim().length >= 20;

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createNetbirdAccount({
      displayName: displayName.trim() || undefined,
      baseUrl: baseUrl.trim() || undefined,
      token: token.trim(),
      houseId: houseId || undefined,
      roomId: houseId && roomId ? roomId : undefined,
    });
    if (success) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Forgejo_Account_Modal_Overlay' className='Forgejo_Account_Modal' onClose={onClose}>
      <span className='Forgejo_Account_Modal_Title'>{t('netbirdModal.title')}</span>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('netbirdModal.name')}</label>
        <Global_Input id='netbird-account-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('netbirdModal.namePlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('netbirdModal.url')}</label>
        <Global_Input id='netbird-account-url' value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={NETBIRD_CLOUD_URL} />
        <span className='Forgejo_Account_Modal_Hint'>{t('netbirdModal.urlHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('netbirdModal.token')}</label>
        <Global_Input id='netbird-account-token' type='password' value={token} onChange={(e) => setToken(e.target.value)} autoComplete='new-password' />
        <span className='Forgejo_Account_Modal_Hint'>{t('netbirdModal.tokenHint')}</span>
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
        <span className='Forgejo_Account_Modal_Hint'>{t('netbirdModal.houseHint')}</span>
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
          {t('netbirdModal.connect')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Netbird_Account_Modal;

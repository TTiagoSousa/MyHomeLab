import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../../Components/Inputs/Global_Dropdown/Global_Dropdown';

interface Medical_Link_Field_Props {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

const Medical_Link_Field = ({ id, label, value, options, onChange }: Medical_Link_Field_Props) => {
  const { t } = useTranslation('health');

  return (
    <div className='Health_Form_Field'>
      <label htmlFor={id}>{label}</label>
      <Global_Dropdown
        id={id}
        value={value}
        onChange={onChange}
        maxVisibleOptions={8}
        options={[{ value: '', label: t('medical.links.none') }, ...options]}
      />
    </div>
  );
};

export default Medical_Link_Field;

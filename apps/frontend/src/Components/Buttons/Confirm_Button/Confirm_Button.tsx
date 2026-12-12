import { useState } from 'react';

interface Confirm_Button_Props {
  className: string;
  label: string;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
}

const Confirm_Button = ({ className, label, confirmLabel, disabled = false, onConfirm }: Confirm_Button_Props) => {
  const [confirming, setConfirming] = useState(false);

  const handleClick = () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    onConfirm();
  };

  return (
    <button
      type='button'
      className={`${className}${confirming ? ' confirm' : ''}`}
      disabled={disabled}
      onClick={handleClick}
      onBlur={() => setConfirming(false)}
    >
      {confirming ? confirmLabel : label}
    </button>
  );
};

export default Confirm_Button;

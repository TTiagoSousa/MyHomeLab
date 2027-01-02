interface Medical_Quick_Option {
  label: string;
  value: string;
}

interface Medical_Quick_Options_Props {
  options: Medical_Quick_Option[];
  onPick: (value: string) => void;
}

const Medical_Quick_Options = ({ options, onPick }: Medical_Quick_Options_Props) => (
  <div className='Medical_Quick'>
    {options.map((option) => (
      <button key={option.label} type='button' onClick={() => onPick(option.value)}>
        {option.label}
      </button>
    ))}
  </div>
);

export default Medical_Quick_Options;

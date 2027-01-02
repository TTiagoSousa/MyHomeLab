interface Medical_Detail_Props {
  label: string;
  value: string | null;
}

const Medical_Detail = ({ label, value }: Medical_Detail_Props) =>
  value ? (
    <p className='Medical_Detail'>
      <span>{label}</span>
      {value}
    </p>
  ) : null;

export default Medical_Detail;

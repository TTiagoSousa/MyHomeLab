interface TargetProps {
  color?: string;
}

const Target = ({ color = 'currentColor' }: TargetProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <circle cx="12" cy="12" r="8" stroke={color} strokeWidth="1.5" />
    <circle cx="12" cy="12" r="4.5" stroke={color} strokeWidth="1.5" />
    <circle cx="12" cy="12" r="1.2" fill={color} />
    <path d="M14.5 9.5 19 5M16.5 4.5 19 5l.5 2.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default Target;

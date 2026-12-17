interface ForwardProps {
  color?: string;
}

const Forward = ({ color = 'currentColor' }: ForwardProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <path d="M14.5 7l5 5-5 5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M19 12h-9a5.5 5.5 0 0 0-5.5 5.5V19" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default Forward;

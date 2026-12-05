interface StopProps {
  color?: string;
}

const Stop = ({ color = 'currentColor' }: StopProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <rect x="6" y="6" width="12" height="12" rx="2" stroke={color} strokeWidth="1.5" fill={color} fillOpacity="0.25" />
  </svg>
);

export default Stop;

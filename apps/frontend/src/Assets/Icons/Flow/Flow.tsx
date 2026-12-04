interface FlowProps {
  color?: string;
}

const Flow = ({ color = 'currentColor' }: FlowProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <rect x="3" y="4" width="6" height="5" rx="1" stroke={color} strokeWidth="1.5" />
    <rect x="15" y="4" width="6" height="5" rx="1" stroke={color} strokeWidth="1.5" />
    <rect x="15" y="15" width="6" height="5" rx="1" stroke={color} strokeWidth="1.5" />
    <path d="M9 6.5h6M12 6.5v11h3" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default Flow;

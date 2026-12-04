interface BranchProps {
  color?: string;
}

const Branch = ({ color = 'currentColor' }: BranchProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <circle cx="6" cy="6" r="2.25" stroke={color} strokeWidth="1.5" />
    <circle cx="18" cy="6" r="2.25" stroke={color} strokeWidth="1.5" />
    <circle cx="6" cy="18" r="2.25" stroke={color} strokeWidth="1.5" />
    <path d="M6 8.25v7.5M18 8.25c0 4.5-6 3.75-10.4 8.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export default Branch;

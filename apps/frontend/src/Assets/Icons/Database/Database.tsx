interface DatabaseProps {
  color?: string;
}

const Database = ({ color = 'currentColor' }: DatabaseProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <ellipse cx="12" cy="6" rx="7" ry="2.75" stroke={color} strokeWidth="1.5" />
    <path d="M5 6V18C5 19.52 8.13 20.75 12 20.75C15.87 20.75 19 19.52 19 18V6" stroke={color} strokeWidth="1.5" />
    <path d="M5 12C5 13.52 8.13 14.75 12 14.75C15.87 14.75 19 13.52 19 12" stroke={color} strokeWidth="1.5" />
  </svg>
);

export default Database;

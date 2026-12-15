interface CalendarProps {
  color?: string;
}

const Calendar = ({ color = 'currentColor' }: CalendarProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <rect x="3.75" y="5.25" width="16.5" height="15" rx="2" stroke={color} strokeWidth="1.5" />
    <path d="M3.75 9.75h16.5M8 3.5v3.5M16 3.5v3.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    <path d="M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01M16 17h.01" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export default Calendar;

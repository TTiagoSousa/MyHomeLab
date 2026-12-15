interface GoogleCalendarProps {
  color?: string;
}

const GoogleCalendar = ({ color = '#4285F4' }: GoogleCalendarProps) => (
  <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <path fill={color} d="M7 1a1 1 0 0 1 1 1v1h8V2a1 1 0 1 1 2 0v1h1.5A3.5 3.5 0 0 1 23 6.5v13a3.5 3.5 0 0 1-3.5 3.5h-15A3.5 3.5 0 0 1 1 19.5v-13A3.5 3.5 0 0 1 4.5 3H6V2a1 1 0 0 1 1-1zM3 9v10.5A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5V9H3z" />
    <path fill={color} d="M6 11.5h3v3H6zm4.5 0h3v3h-3zm4.5 0h3v3h-3zM6 16h3v3H6zm4.5 0h3v3h-3z" />
  </svg>
);

export default GoogleCalendar;

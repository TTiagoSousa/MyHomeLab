import { DEFAULT_TAG_ICON, TAG_ICONS } from './tagIcons';

interface Tag_Icon_Props {
  name: string;
  size?: number;
}

const Tag_Icon = ({ name, size = 14 }: Tag_Icon_Props) => {
  const Lucide = TAG_ICONS[name] ?? TAG_ICONS[DEFAULT_TAG_ICON];
  return <Lucide size={size} strokeWidth={1.75} aria-hidden='true' focusable='false' />;
};

export default Tag_Icon;

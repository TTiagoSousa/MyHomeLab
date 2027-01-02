import { useTranslation } from 'react-i18next';
import './Pagination.scss';

interface Pagination_Props {
  page: number;
  pages: number;
  total: number;
  onPage: (page: number) => void;
}

const Pagination = ({ page, pages, total, onPage }: Pagination_Props) => {
  const { t } = useTranslation('ui');
  if (pages <= 1) return null;

  return (
    <nav className='Pagination' aria-label={t('pagination.label')}>
      <span className='Pagination_info'>{t('pagination.info', { page, pages, total })}</span>
      <div className='Pagination_buttons'>
        <button type='button' disabled={page <= 1} onClick={() => onPage(page - 1)}>
          {t('pagination.previous')}
        </button>
        <button type='button' disabled={page >= pages} onClick={() => onPage(page + 1)}>
          {t('pagination.next')}
        </button>
      </div>
    </nav>
  );
};

export default Pagination;

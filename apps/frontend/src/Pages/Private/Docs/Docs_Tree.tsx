import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DocSection, DocSummary } from '../../../Hooks/Docs/docTypes';
import * as Icon from '../../../Imports/icons';
import Doc_Tree_Item from './Doc_Tree_Item';
import Docs_Name_Input from './Docs_Name_Input';
import Docs_Section_Node, { type Docs_Section_Actions } from './Docs_Section_Node';
import { childSections, childrenByParent, docSiblings, isTopLevel } from './docTree';
import { useDropZone } from './docsDrag';
import { useTreeState } from './useTreeState';

interface Docs_Tree_Props {
  docs: DocSummary[];
  sections: DocSection[];
  actions: Docs_Section_Actions & { dropToRoot: Parameters<typeof useDropZone>[1] };
  addingSection: boolean;
  onAddingSection: (adding: boolean) => void;
  onSelect: (id: string) => void;
}

const Docs_Tree = ({ docs, sections, actions, addingSection, onAddingSection, onSelect }: Docs_Tree_Props) => {
  const { t } = useTranslation('docs');
  const { isOpen, toggle } = useTreeState();
  const [hintClosed, setHintClosed] = useState(false);
  const childrenOf = childrenByParent(docs);
  const roots = childSections(sections, null);
  const rootDocs = docSiblings(docs, null, null).filter((doc) => isTopLevel(doc, docs));
  const root = useDropZone(() => true, actions.dropToRoot);

  return (
    <div className='Docs_Tree'>
      {roots.map((section) => (
        <Docs_Section_Node
          key={section.id}
          section={section}
          sections={sections}
          docs={docs}
          childrenOf={childrenOf}
          actions={actions}
          isOpen={isOpen}
          onToggle={toggle}
          onSelect={onSelect}
        />
      ))}

      {rootDocs.map((doc) => (
        <Doc_Tree_Item
          key={doc.id}
          doc={doc}
          childrenOf={childrenOf}
          isOpen={isOpen}
          onToggle={toggle}
          onSelect={onSelect}
          onDropBefore={actions.dropBeforeDoc}
        />
      ))}

      <div className={`Docs_Tree_Root_Drop${root.over ? ' over' : ''}`} {...root.handlers}>
        {t('tree.dropToRoot')}
      </div>

      {addingSection ? (
        <Docs_Name_Input
          placeholder={t('tree.sectionName')}
          onSave={async (name) => {
            await actions.createSection(name, null);
            onAddingSection(false);
          }}
          onCancel={() => onAddingSection(false)}
        />
      ) : (
        <button type='button' className='Docs_Tree_Add' onClick={() => onAddingSection(true)}>
          <Icon.Plus />
          {t('tree.newSection')}
        </button>
      )}

      {roots.length === 0 && !hintClosed && (
        <p className='Docs_Tree_Hint'>
          <span>{t('tree.sectionsHint')}</span>
          <button type='button' onClick={() => setHintClosed(true)} aria-label={t('intro.close')}>
            <Icon.Close />
          </button>
        </p>
      )}
    </div>
  );
};

export default Docs_Tree;

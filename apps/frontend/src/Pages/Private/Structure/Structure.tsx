import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ReactFlowProvider } from '@xyflow/react';
import { useHouses } from '../../../Hooks/Settings/useHouses';
import { useStructure, type Diagram_Edge, type Diagram_Node } from '../../../Hooks/Structure/useStructure';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { dateLocale } from '../../../i18n';
import * as Icon from '../../../Imports/icons';
import Structure_Canvas from './Structure_Canvas';
import { layoutDiagram, nextBoxPosition } from './structureLayout';
import './Structure.scss';

const SELECTED_HOUSE_KEY = 'structure.house';

type Panel = 'ask' | 'box' | null;

const Structure = () => {
  const { t } = useTranslation('structure');
  const navigate = useNavigate();
  const { houses, loading: loadingHouses } = useHouses();
  const [selectedId, setSelectedId] = useState(localStorage.getItem(SELECTED_HOUSE_KEY));
  const house = houses.find((item) => item.id === selectedId) ?? houses[0];
  const { state, loading, saving, error, saveDiagram, generate } = useStructure(house?.id ?? null);
  const [panel, setPanel] = useState<Panel>(null);
  const [request, setRequest] = useState('');
  const [boxLabel, setBoxLabel] = useState('');
  const [boxRoom, setBoxRoom] = useState('');
  const [fitKey, setFitKey] = useState(1);
  const [fittedFor, setFittedFor] = useState('');

  const rooms = house?.rooms ?? [];
  const diagram = state?.diagram ?? null;
  const generating = Boolean(state?.generating);
  const nodes = diagram ? layoutDiagram(diagram.nodes, diagram.edges, rooms.map((room) => room.id)) : [];
  const edges = diagram?.edges ?? [];
  const fitToken = `${house?.id ?? ''}|${diagram?.generatedAt ?? ''}`;

  if (diagram && fitToken !== fittedFor) {
    setFittedFor(fitToken);
    setFitKey((key) => key + 1);
  }

  const selectHouse = (id: string) => {
    setSelectedId(id);
    localStorage.setItem(SELECTED_HOUSE_KEY, id);
    setPanel(null);
  };

  const handleChange = (nextNodes: Diagram_Node[], nextEdges: Diagram_Edge[]) => {
    void saveDiagram(nextNodes, nextEdges);
  };

  const handleGenerate = async () => {
    if (await generate(request.trim())) {
      setPanel(null);
      setRequest('');
    }
  };

  const handleAddBox = async () => {
    const label = boxLabel.trim();
    if (!label) return;
    const position = nextBoxPosition(nodes);
    const box: Diagram_Node = { id: `custom-${Date.now()}`, kind: 'custom', label, roomId: boxRoom || null, x: position.x, y: position.y, manual: true };
    if (await saveDiagram([...nodes, box], edges)) {
      setPanel(null);
      setBoxLabel('');
      setBoxRoom('');
    }
  };

  const togglePanel = (next: Panel) => setPanel(panel === next ? null : next);

  const generatedAt = diagram?.generatedAt
    ? new Date(diagram.generatedAt).toLocaleString(dateLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null;

  const errorText = error || state?.error;

  return (
    <div className='Structure'>
      <header>
        <div className='Right_Side'>
          <span>{t('title')}</span>
          <p className='Structure_subtitle'>{t('subtitle')}</p>
        </div>

        {house && (
          <div className='Left_Side'>
            {state?.guideDocId && (
              <button type='button' className='Structure_ghost' onClick={() => navigate(`/MyHomeLab/Docs/${state.guideDocId}`)}>
                <Icon.Doc />
                {t('toolbar.rules')}
              </button>
            )}
            <button type='button' className={`Structure_ghost${panel === 'box' ? ' active' : ''}`} onClick={() => togglePanel('box')} disabled={generating}>
              <Icon.Plus />
              {t('toolbar.addBox')}
            </button>
            <button type='button' className='Structure_solid' onClick={() => togglePanel('ask')} disabled={generating}>
              <Icon.Spark />
              {generating ? t('toolbar.generating') : t('toolbar.ask')}
            </button>
          </div>
        )}
      </header>

      {!loadingHouses && houses.length === 0 && (
        <div className='Structure_empty'>
          <span className='Structure_empty_title'>{t('empty.noHouses.title')}</span>
          <span>{t('empty.noHouses.text')}</span>
          <button type='button' onClick={() => navigate('/MyHomeLab/Settings')}>
            {t('empty.noHouses.action')}
          </button>
        </div>
      )}

      {houses.length > 0 && (
        <div className='Structure_tabs' role='tablist' aria-label={t('tabs')}>
          {houses.map((item) => (
            <button key={item.id} type='button' role='tab' aria-selected={item.id === house?.id} className={item.id === house?.id ? 'active' : ''} onClick={() => selectHouse(item.id)}>
              <Icon.House />
              {item.name}
            </button>
          ))}
        </div>
      )}

      {panel === 'ask' && (
        <form
          className='Structure_panel'
          onSubmit={(event) => {
            event.preventDefault();
            if (!generating) void handleGenerate();
          }}
        >
          <div className='Structure_panel_field'>
            <label htmlFor='structure-request'>{t('ask.label')}</label>
            <Global_Input id='structure-request' value={request} maxLength={500} placeholder={t('ask.placeholder')} onChange={(event) => setRequest(event.target.value)} />
            <span className='Structure_hint'>{t('ask.hint')}</span>
          </div>
          <div className='Structure_panel_actions'>
            <button type='button' className='Structure_ghost' onClick={() => setPanel(null)}>
              {t('common:actions.cancel')}
            </button>
            <button type='submit' className='Structure_solid' disabled={generating}>
              {t('ask.submit')}
            </button>
          </div>
        </form>
      )}

      {panel === 'box' && (
        <form
          className='Structure_panel'
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving) void handleAddBox();
          }}
        >
          <div className='Structure_panel_field'>
            <label htmlFor='structure-box-label'>{t('box.label')}</label>
            <Global_Input id='structure-box-label' value={boxLabel} maxLength={80} placeholder={t('box.placeholder')} onChange={(event) => setBoxLabel(event.target.value)} />
          </div>
          {rooms.length > 0 && (
            <div className='Structure_panel_field'>
              <label>{t('box.room')}</label>
              <Global_Dropdown
                value={boxRoom}
                options={[{ value: '', label: t('box.noRoom') }, ...rooms.map((room) => ({ value: room.id, label: room.name }))]}
                onChange={setBoxRoom}
                searchable={false}
              />
            </div>
          )}
          <div className='Structure_panel_actions'>
            <button type='button' className='Structure_ghost' onClick={() => setPanel(null)}>
              {t('common:actions.cancel')}
            </button>
            <button type='submit' className='Structure_solid' disabled={saving || !boxLabel.trim()}>
              {t('box.submit')}
            </button>
          </div>
        </form>
      )}

      {generating && (
        <p className='Structure_status' role='status'>
          <span className='Structure_status_dot' aria-hidden='true' />
          {t('status.generating')}
        </p>
      )}

      {errorText && (
        <p className='Structure_error' role='alert'>
          {errorText}
        </p>
      )}

      {house && !loading && !diagram && !generating && (
        <div className='Structure_empty'>
          <span className='Structure_empty_title'>{t('empty.noDiagram.title')}</span>
          <span>{t('empty.noDiagram.text')}</span>
          <button type='button' onClick={() => setPanel('ask')}>
            {t('toolbar.ask')}
          </button>
        </div>
      )}

      {house && diagram && (
        <div className='Structure_board'>
          <ReactFlowProvider>
            <Structure_Canvas key={house.id} nodes={nodes} edges={edges} rooms={rooms} fitKey={fitKey} onChange={handleChange} />
          </ReactFlowProvider>
        </div>
      )}

      {house && diagram && (
        <p className='Structure_footer'>
          {generatedAt ? t('footer.generated', { date: generatedAt }) : t('footer.manual')} · {t('footer.count', { count: nodes.length })}
          {saving && ` · ${t('footer.saving')}`}
          <span className='Structure_footer_hint'>{t('footer.hint')}</span>
        </p>
      )}
    </div>
  );
};

export default Structure;

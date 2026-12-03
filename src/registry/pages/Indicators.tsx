import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, FileText, Pencil, Plus, ScanText, Trash2 } from 'lucide-react'
import { registryApi } from '../api'
import { PdfPreview } from '../PdfPreview'
import { documentTypes, findRevision, formatValue, indicatorLabels, territoryName } from '../model'
import type { DocumentRecord, Id, Indicator, IndicatorInput, IndicatorStatus, MetricDefinition, Territory } from '../model'
import { Badge, Button, Empty, Field, MatchesText, Modal, Notice, PageHeader, RequestError, SearchField, Table, matchesSearch } from '../ui'
import { ProcessingBadge } from './Documents'

interface Props {
  documents: DocumentRecord[]
  territories: Territory[]
  indicators: Indicator[]
  metrics: MetricDefinition[]
}
const statusTone = { unreviewed: 'neutral', needs_review: 'amber', confirmed: 'green' } as const

export function Indicators(props: Props & { openReview: (revisionId: Id, indicatorId: Id) => void }) {
  const { documents, territories, indicators, metrics, openReview } = props
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('')
  const [territory, setTerritory] = useState('')
  const [zone, setZone] = useState('')
  const [type, setType] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<Indicator | 'new' | null>(null)
  const matchingTerritories = territories.filter((item) => (!region || item.region === region) && (!territory || item.id === territory))
  const zones = [...new Set(matchingTerritories.flatMap((item) => item.zones))].sort()
  const categories = [...new Set(metrics.map((item) => item.category))]
  const filtered = indicators.filter((item) => {
    const source = findRevision(documents, item.revisionId)
    const metric = metrics.find((entry) => entry.key === item.metricKey)
    return matchingTerritories.some((entry) => entry.id === source?.doc.territoryId) &&
      (!zone || item.zone === zone) && (!type || source?.doc.type === type) &&
      (!category || metric?.category === category) && (!status || item.status === status) &&
      matchesSearch(query, item.originalName, metric?.name, item.conditions)
  })
  return <>
    <PageHeader title="Реестр нормативных показателей" description="Поиск и проверка показателей по территориям и источникам"
      actions={<Button variant="primary" onClick={() => setEditing('new')} disabled={!documents.length}><Plus size={18} /> Добавить показатель</Button>} />
    <section className="r-panel" aria-label="Список показателей">
      <div className="r-panel-heading"><h2>Показатели</h2><span className="r-counter">{filtered.length}</span></div>
      <div className="r-toolbar r-filter-grid">
        <SearchField value={query} onChange={setQuery} label="Поиск по показателям" placeholder="Поиск по названию" />
        <select aria-label="Регион" value={region} onChange={(event) => { setRegion(event.target.value); setTerritory(''); setZone('') }}>
          <option value="">Все регионы</option>
          {[...new Set(territories.map((item) => item.region))].map((item) => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="Город или территория" value={territory} onChange={(event) => { setTerritory(event.target.value); setZone('') }}>
          <option value="">Все территории</option>
          {territories.filter((item) => !region || item.region === region).map((item) => <option value={item.id} key={item.id}>{territoryName(item)}</option>)}
        </select>
        <select aria-label="Зона" value={zone} onChange={(event) => setZone(event.target.value)}>
          <option value="">Все зоны</option>{zones.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="Тип источника" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">Все типы документов</option>{documentTypes.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="Категория показателя" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">Все категории</option>{categories.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="Статус проверки" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">Все статусы</option>
          {Object.entries(indicatorLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </div>
      <IndicatorTable {...props} indicators={filtered} onEdit={setEditing} onSource={(item) => openReview(item.revisionId, item.id)} />
    </section>
    {editing && <IndicatorForm {...props} indicator={editing === 'new' ? undefined : editing} close={() => setEditing(null)} />}
  </>
}

export function Review(props: Props & { initialRevision: Id; initialIndicator?: Id; mock: boolean; openDocuments: () => void }) {
  const { documents, territories, indicators, initialRevision, initialIndicator, mock, openDocuments } = props
  const first = documents.find((doc) => doc.revisions.length)?.revisions.at(-1)?.id ?? ''
  const [revisionId, setRevisionId] = useState(initialRevision || first)
  const [sourceId, setSourceId] = useState(initialIndicator)
  const [editing, setEditing] = useState<Indicator | 'new' | null>(null)
  const [recognize, recognition] = registryApi.useRecognizeMutation()
  const selected = findRevision(documents, revisionId)
  const sorted = indicators.filter((item) => item.revisionId === revisionId)
  const source = sorted.find((item) => item.id === sourceId)
  return <>
    <PageHeader title="Распознавание нормативов" description="Сопоставьте найденные показатели с оригиналом и подтвердите значения"
      actions={<Button onClick={openDocuments}><FileText size={17} /> Документы</Button>} />
    {!selected ? <div className="r-panel"><Empty title="Нет редакций для проверки" text="Загрузите нормативный PDF в разделе документов." /></div> : <>
      <div className="r-panel r-review-header">
        <div className="r-toolbar">
          <select aria-label="Документ и редакция для проверки" value={revisionId} onChange={(event) => {
            setRevisionId(event.target.value); setSourceId(undefined); recognition.reset()
          }}>
            {documents.map((doc) => <optgroup key={doc.id} label={doc.title}>
              {[...doc.revisions].reverse().map((revision) => <option key={revision.id} value={revision.id}>
                {doc.type} № {doc.number} · редакция {revision.version}
              </option>)}
            </optgroup>)}
          </select>
          <ProcessingBadge status={selected.revision.processing.status} />
          {['idle', 'failed'].includes(selected.revision.processing.status) && <Button variant="primary" disabled={recognition.isLoading}
            onClick={() => void recognize(revisionId)}><ScanText size={17} /> Запустить распознавание</Button>}
        </div>
        <RequestError error={recognition.error} />
        {selected.revision.processing.message ? <Notice>{selected.revision.processing.message}</Notice>
          : mock && <Notice>Деморежим использует учебные значения. Для загруженных файлов показатели нужно сверить вручную.</Notice>}
      </div>
      <div className="r-review-grid">
        <section className="r-panel" aria-label="Оригинал документа">
          <div className="r-panel-heading"><div><h2>Оригинал PDF</h2>
            <p>{territoryName(territories.find((item) => item.id === selected.doc.territoryId))} · редакция {selected.revision.version}</p></div></div>
          <PdfPreview revision={selected.revision} page={source?.source.page} />
          {source?.source.excerpt && <blockquote className="r-excerpt">{source.source.excerpt}</blockquote>}
        </section>
        <section className="r-panel" aria-label="Результаты распознавания">
          <div className="r-panel-heading r-wrap"><div><h2>На проверке</h2>
            <p>Подтверждено {sorted.filter((item) => item.status === 'confirmed').length} из {sorted.length}</p></div>
            <Button onClick={() => setEditing('new')}><Plus size={17} /> Добавить вручную</Button></div>
          <IndicatorTable {...props} indicators={sorted} compact onEdit={setEditing} selectedId={sourceId}
            onSource={(item) => setSourceId(item.id)} />
        </section>
      </div>
      {editing && <IndicatorForm {...props} indicator={editing === 'new' ? undefined : editing}
        lockedRevision={revisionId} close={() => setEditing(null)} />}
    </>}
  </>
}

function IndicatorTable({ indicators, metrics, documents, territories, onEdit, onSource, selectedId, compact }: Props & {
  onEdit: (item: Indicator) => void; onSource: (item: Indicator) => void; selectedId?: Id; compact?: boolean
}) {
  const [removing, setRemoving] = useState<Indicator>()
  const [save, saveRequest] = registryApi.useSaveIndicatorMutation()
  const [remove, removeRequest] = registryApi.useDeleteIndicatorMutation()
  async function confirm(indicator: Indicator) {
    if (indicator.value === null || (indicator.source.page === null && !indicator.source.reference)) {
      onEdit(indicator); return
    }
    const { id, ...input } = indicator
    await save({ id, input: { ...input, status: 'confirmed' } })
  }
  return <>
    <RequestError error={saveRequest.error} />
    {!indicators.length ? <Empty title="Показатели не найдены" text={compact ? 'Запустите распознавание или добавьте показатель вручную.' : 'Измените запрос или сбросьте один из фильтров.'} />
      : <Table header={compact ? ['Показатель', 'Значение', 'Статус', ''] : ['Показатель', 'Территория', 'Значение', 'Источник', 'Статус', '']}>
        {indicators.map((item) => {
          const metric = metrics.find((entry) => entry.key === item.metricKey)
          const origin = findRevision(documents, item.revisionId)
          const title = metric?.name ?? item.originalName
          const location = item.source.page ? 'Стр. ' + item.source.page : item.source.reference
          const sourceLabel = (origin ? 'Ред. ' + origin.revision.version : '') + (location ? ' · ' + location : '')
          return <tr key={item.id} className={selectedId === item.id ? 'r-row-selected' : undefined}>
            <td><MatchesText title={title} subtitle={item.originalName !== title ? item.originalName : metric?.category} />
              {item.conditions && <span className="r-cell-subtitle">{item.conditions}</span>}
              {compact && <button className="r-text-button" type="button" onClick={() => onSource(item)}>{location || 'Показать PDF'}</button>}</td>
            {!compact && <td><MatchesText title={territoryName(territories.find((entry) => entry.id === origin?.doc.territoryId))} subtitle={item.zone ?? undefined} /></td>}
            <td><MatchesText title={formatValue(item.value)} subtitle={item.unit} /></td>
            {!compact && <td><button className="r-text-button" type="button" onClick={() => onSource(item)}>{origin?.doc.type} № {origin?.doc.number}</button>
              <span className="r-cell-subtitle">{sourceLabel}</span></td>}
            <td><Badge tone={statusTone[item.status]}>{indicatorLabels[item.status]}</Badge></td>
            <td><div className="r-row-actions">
              {item.status !== 'confirmed' && <Button variant="quiet" title="Подтвердить" aria-label={'Подтвердить: ' + title}
                disabled={saveRequest.isLoading} onClick={() => void confirm(item)}><Check size={17} /></Button>}
              <Button variant="quiet" title="Редактировать" aria-label={'Редактировать: ' + title} onClick={() => onEdit(item)}><Pencil size={16} /></Button>
              <Button variant="quiet" title="Удалить" aria-label={'Удалить: ' + title} onClick={() => { removeRequest.reset(); setRemoving(item) }}><Trash2 size={16} /></Button>
            </div></td>
          </tr>
        })}
      </Table>}
    {removing && <Modal title="Удалить показатель?" onClose={() => setRemoving(undefined)}>
      <div className="r-form"><p>{removing.originalName}. Показатель исчезнет из реестра. Опубликованные версии сохранят его снимок.</p>
        <RequestError error={removeRequest.error} />
        <div className="r-form-actions"><Button onClick={() => setRemoving(undefined)}>Отмена</Button>
          <Button variant="danger" disabled={removeRequest.isLoading} onClick={async () => {
            try { await remove(removing.id).unwrap(); setRemoving(undefined) } catch { /* shown above */ }
          }}>Удалить</Button></div></div>
    </Modal>}
  </>
}

function IndicatorForm({ indicator, lockedRevision, documents, territories, metrics, close }: Props & {
  indicator?: Indicator; lockedRevision?: Id; close: () => void
}) {
  const [revisionId, setRevisionId] = useState(lockedRevision ?? indicator?.revisionId ?? documents[0]?.revisions.at(-1)?.id ?? '')
  const [zone, setZone] = useState(indicator?.zone ?? '')
  const [save, request] = registryApi.useSaveIndicatorMutation()
  const origin = findRevision(documents, revisionId)
  const territory = territories.find((item) => origin?.doc.territoryId === item.id)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = String(form.get('value')).trim()
    const page = String(form.get('page')).trim()
    const input: IndicatorInput = {
      revisionId, zone: zone || null, metricKey: String(form.get('metricKey')), originalName: String(form.get('originalName')).trim(),
      value: value ? Number(value) : null, unit: String(form.get('unit')).trim(), conditions: String(form.get('conditions')).trim(),
      formula: String(form.get('formula')).trim(), status: form.get('status') as IndicatorStatus,
      source: { page: page ? Number(page) : null, reference: String(form.get('reference')).trim(), excerpt: String(form.get('excerpt')).trim() },
    }
    try { await save({ id: indicator?.id, input }).unwrap(); close() } catch { /* shown below */ }
  }
  return <Modal title={indicator ? 'Редактирование показателя' : 'Новый нормативный показатель'} onClose={close} wide>
    <form className="r-form" onSubmit={submit}>
      <div className="r-fields">
        <Field label="Исходное название" wide><input name="originalName" defaultValue={indicator?.originalName} required maxLength={250} /></Field>
        <Field label="Показатель"><select name="metricKey" defaultValue={indicator?.metricKey ?? ''} required>
          <option value="" disabled>Выберите показатель</option>
          {metrics.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
        </select></Field>
        <Field label="Источник и редакция"><select aria-label="Источник и редакция" value={revisionId}
          disabled={!!lockedRevision} onChange={(event) => { setRevisionId(event.target.value); setZone('') }} required>
          {documents.map((doc) => <optgroup key={doc.id} label={doc.title}>
            {doc.revisions.map((revision) => <option value={revision.id} key={revision.id}>{doc.type} № {doc.number} · редакция {revision.version}</option>)}
          </optgroup>)}
        </select></Field>
        <Field label="Значение"><input name="value" type="number" step="any" defaultValue={indicator?.value ?? ''} /></Field>
        <Field label="Единица измерения"><input name="unit" defaultValue={indicator?.unit} required maxLength={150} /></Field>
        <Field label="Территориальная зона"><select value={zone} onChange={(event) => setZone(event.target.value)}>
          <option value="">Вся территория</option>{territory?.zones.map((item) => <option key={item}>{item}</option>)}
        </select></Field>
        <Field label="Статус"><select name="status" defaultValue={indicator?.status === 'confirmed' ? 'needs_review' : indicator?.status ?? 'unreviewed'}>
          {Object.entries(indicatorLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></Field>
        <Field label="Страница"><input name="page" type="number" min="1" defaultValue={indicator?.source.page ?? ''} /></Field>
        <Field label="Таблица или пункт"><input name="reference" defaultValue={indicator?.source.reference} maxLength={180} /></Field>
        <Field label="Условия применения" wide><textarea name="conditions" rows={2} defaultValue={indicator?.conditions} maxLength={1000} /></Field>
        <Field label="Фрагмент источника" wide><textarea name="excerpt" rows={2} defaultValue={indicator?.source.excerpt} maxLength={1000} /></Field>
        <Field label="Расчётная зависимость" wide><input name="formula" defaultValue={indicator?.formula} maxLength={250} /></Field>
      </div>
      {territory && <p className="r-metadata">Территория документа: {territoryName(territory)}. Проверьте зону и условия в оригинале.</p>}
      <RequestError error={request.error} />
      <div className="r-form-actions"><Button onClick={close}>Отмена</Button>
        <Button type="submit" variant="primary" disabled={request.isLoading}>Сохранить</Button></div>
    </form>
  </Modal>
}

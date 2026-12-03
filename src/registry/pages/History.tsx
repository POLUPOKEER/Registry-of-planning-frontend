import { useState } from 'react'
import { FileText, GitCompare, Layers } from 'lucide-react'
import { findRevision, formatDate, formatValue, indicatorKey, territoryName } from '../model'
import type { DocumentRecord, Indicator, MetricDefinition, RegistryTemplate, Territory } from '../model'
import { Badge, Button, Empty, Field, MatchesText, PageHeader, Table } from '../ui'

interface Props {
  documents: DocumentRecord[]
  templates: RegistryTemplate[]
  indicators: Indicator[]
  metrics: MetricDefinition[]
  territories: Territory[]
  initialMode: 'documents' | 'templates'
}
type Side = { indicator: Indicator; formula: string; parameter?: string }
type Choice = { id: string; label: string; items: Side[] }
type Series = { id: string; label: string; choices: Choice[] }
type ComparisonStatus = 'added' | 'removed' | 'changed' | 'same'

export function History({ documents, templates, indicators, metrics, territories, initialMode }: Props) {
  const [mode, setMode] = useState(initialMode)
  const documentSeries: Series[] = documents.filter((item) => item.revisions.length > 1).map((doc) => ({
    id: doc.id,
    label: doc.type + ' № ' + doc.number + ' · ' + territoryName(territories.find((item) => item.id === doc.territoryId)),
    choices: doc.revisions.map((revision) => ({
      id: revision.id, label: 'Редакция ' + revision.version + ' · ' + formatDate(revision.approvedAt),
      items: indicators.filter((item) => item.revisionId === revision.id).map((indicator) => ({ indicator, formula: indicator.formula })),
    })),
  }))
  const templateSeries: Series[] = templates.filter((item) => item.versions.length > 1).map((template) => ({
    id: template.id, label: template.name,
    choices: template.versions.map((version) => ({
      id: version.id, label: 'Версия ' + version.version + ' · ' + (version.publishedAt ? 'Опубликована' : 'Черновик'),
      items: version.items,
    })),
  }))
  const current = mode === 'documents' ? documentSeries : templateSeries

  return <>
    <PageHeader title="История изменений" description="Сравнение нормативов в редакциях документов и версиях шаблонов ТЭП" />
    <div className="r-switcher" aria-label="Объект сравнения">
      <Button variant={mode === 'documents' ? 'primary' : 'quiet'} aria-pressed={mode === 'documents'} onClick={() => setMode('documents')}><FileText size={17} /> Редакции документов</Button>
      <Button variant={mode === 'templates' ? 'primary' : 'quiet'} aria-pressed={mode === 'templates'} onClick={() => setMode('templates')}><Layers size={17} /> Версии шаблонов</Button>
    </div>
    {current.length ? <Comparison key={mode} series={current} metrics={metrics} documents={documents} />
      : <section className="r-panel"><Empty title="Пока нечего сравнивать" text={mode === 'documents'
        ? 'Добавьте новую редакцию к существующему документу.' : 'Сохраните новую версию опубликованного шаблона.'} /></section>}
  </>
}

function Comparison({ series, metrics, documents }: { series: Series[]; metrics: MetricDefinition[]; documents: DocumentRecord[] }) {
  const [seriesId, setSeriesId] = useState(series[0].id)
  const [leftId, setLeftId] = useState('')
  const [rightId, setRightId] = useState('')
  const [changesOnly, setChangesOnly] = useState(true)
  const selected = series.find((item) => item.id === seriesId) ?? series[0]
  const left = selected.choices.find((item) => item.id === leftId) ?? selected.choices.at(-2)!
  const right = selected.choices.find((item) => item.id === rightId) ?? selected.choices.at(-1)!
  const allKeys = [...new Set([...left.items, ...right.items].map(({ indicator }) => indicatorKey(indicator)))]
  const rows = allKeys.map((key) => {
    const before = left.items.filter(({ indicator }) => indicatorKey(indicator) === key)
    const after = right.items.filter(({ indicator }) => indicatorKey(indicator) === key)
    const view = (items: Side[]) => items.map(({ indicator, formula, parameter }) => JSON.stringify([indicator.value, indicator.unit, formula, parameter])).sort().join('\n')
    const status: ComparisonStatus = !before.length ? 'added' : !after.length ? 'removed' : view(before) !== view(after) ? 'changed' : 'same'
    return { key, before, after, status, indicator: (after[0] ?? before[0]).indicator }
  })
  const filtered = rows.filter((item) => !changesOnly || item.status !== 'same')
  const labels = { added: 'Добавлен', removed: 'Удалён', changed: 'Изменён', same: 'Без изменений' } as const
  const tones = { added: 'green', removed: 'red', changed: 'amber', same: 'neutral' } as const

  return <section className="r-panel" aria-label="Сравнение">
    <div className="r-panel-heading"><span className="r-cell-icon"><GitCompare size={18} /></span><h2>Сравнение</h2></div>
    <div className="r-toolbar r-comparison">
      <Field label="Объект"><select value={selected.id} onChange={(event) => {
        setSeriesId(event.target.value); setLeftId(''); setRightId('')
      }}>{series.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field>
      <Field label="Было"><select value={left.id} onChange={(event) => setLeftId(event.target.value)}>
        {selected.choices.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></Field>
      <Field label="Стало"><select value={right.id} onChange={(event) => setRightId(event.target.value)}>
        {selected.choices.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></Field>
      <label className="r-check"><input type="checkbox" checked={changesOnly} onChange={(event) => setChangesOnly(event.target.checked)} /> Только изменения</label>
    </div>
    {!filtered.length ? <Empty title={left.id === right.id ? 'Выбрана одна версия' : 'Изменения не найдены'}
      text={left.id === right.id ? 'Выберите две разные версии или редакции.' : 'Отключите фильтр, чтобы посмотреть все значения.'} />
      : <Table header={['Показатель', 'Было', 'Стало', 'Изменение']}>
        {filtered.map((row) => <tr key={row.key}>
          <td><MatchesText title={metrics.find((item) => item.key === row.indicator.metricKey)?.name ?? row.indicator.originalName}
            subtitle={[row.indicator.zone, row.indicator.conditions].filter(Boolean).join(' · ')} /></td>
          <td><Values items={row.before} documents={documents} /></td>
          <td><Values items={row.after} documents={documents} /></td>
          <td><Badge tone={tones[row.status]}>{labels[row.status]}</Badge></td>
        </tr>)}
      </Table>}
  </section>
}

function Values({ items, documents }: { items: Side[]; documents: DocumentRecord[] }) {
  if (!items.length) return '—'
  return <div className="r-history-values">{items.map(({ indicator, parameter, formula }) => {
    const source = findRevision(documents, indicator.revisionId)
    return <div key={indicator.id}><MatchesText title={formatValue(indicator.value) + ' ' + indicator.unit}
      subtitle={[parameter, formula, source && 'ред. ' + source.revision.version, indicator.source.reference].filter(Boolean).join(' · ')} /></div>
  })}</div>
}

import { useState } from 'react'
import type { FormEvent } from 'react'
import { Building2, ClipboardList, FileText, Layers, MapPin, Pencil, Plus } from 'lucide-react'
import { registryApi } from '../api'
import { territoryLabels, territoryName } from '../model'
import type { DocumentRecord, Indicator, RegistryTemplate, Territory, TerritoryInput, TerritoryStatus } from '../model'
import { Badge, Button, Empty, Field, MatchesText, Modal, PageHeader, RequestError, SearchField, Table, matchesSearch } from '../ui'

interface Props {
  territories: Territory[]
  documents: DocumentRecord[]
  indicators: Indicator[]
  templates: RegistryTemplate[]
  openDocuments: (territoryId: string) => void
}

const statusTone = { draft: 'neutral', confirmed: 'green', needs_update: 'amber' } as const

export function Territories({ territories, documents, indicators, templates, openDocuments }: Props) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<Territory | 'new' | null>(null)
  const filtered = territories.filter((item) => (!status || item.status === status)
    && matchesSearch(query, item.city, item.region, ...item.zones))
  const summaries = [
    { label: 'Территории', value: territories.length, icon: MapPin, color: 'blue' },
    { label: 'Нормативные документы', value: documents.length, icon: FileText, color: 'violet' },
    { label: 'Подтверждённые показатели', value: indicators.filter((item) => item.status === 'confirmed').length, icon: ClipboardList, color: 'green' },
    { label: 'Опубликованные шаблоны', value: templates.filter((item) => item.versions.some((version) => version.publishedAt)).length, icon: Layers, color: 'amber' },
  ]

  return <>
    <PageHeader title="Реестр территорий" description="Города, регионы и их нормативные данные"
      actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Добавить территорию</Button>} />
    <div className="r-stat-grid">
      {summaries.map(({ label, value, icon: Icon, color }) => <div className="r-stat" key={label}>
        <div className={'r-stat-icon r-icon-' + color}><Icon size={20} aria-hidden="true" /></div>
        <span className="r-stat-value">{value}</span><span className="r-stat-label">{label}</span>
      </div>)}
    </div>
    <section className="r-panel" aria-label="Территории">
      <div className="r-panel-heading"><h2>Территории</h2><span className="r-counter">{filtered.length}</span></div>
      <div className="r-toolbar">
        <SearchField value={query} onChange={setQuery} label="Поиск по территории" placeholder="Поиск по городу или региону" />
        <select aria-label="Статус территории" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">Все статусы</option>
          {Object.entries(territoryLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </div>
      {filtered.length ? <Table header={['Территория', 'Зоны', 'Документы', 'Шаблоны', 'Статус', '']}>
        {filtered.map((item) => <tr key={item.id}>
          <td><div className="r-cell-with-icon"><div className="r-cell-icon"><Building2 size={17} aria-hidden="true" /></div>
            <div><MatchesText title={territoryName(item)} subtitle={item.city ? item.region : 'Регион'} /></div>
          </div></td>
          <td><div className="r-zones">{item.zones.length ? item.zones.map((zone) => <span key={zone}>{zone}</span>) : '—'}</div></td>
          <td><button className="r-text-button" type="button" aria-label={'Документы: ' + territoryName(item)} onClick={() => openDocuments(item.id)}>
            {documents.filter((document) => document.territoryId === item.id).length}
          </button></td>
          <td>{templates.filter((template) => template.territoryId === item.id).length}</td>
          <td><Badge tone={statusTone[item.status]}>{territoryLabels[item.status]}</Badge></td>
          <td><Button variant="quiet" aria-label={'Редактировать: ' + territoryName(item)} onClick={() => setEditing(item)}><Pencil size={16} /></Button></td>
        </tr>)}
      </Table> : <Empty title="Территории не найдены" text="Уточните запрос или выберите другой статус." />}
    </section>
    {editing && <TerritoryForm territory={editing === 'new' ? undefined : editing} close={() => setEditing(null)} />}
  </>
}

function TerritoryForm({ territory, close }: { territory?: Territory; close: () => void }) {
  const [save, request] = registryApi.useSaveTerritoryMutation()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input: TerritoryInput = {
      city: String(form.get('city')).trim() || null,
      region: String(form.get('region')).trim(),
      zones: [...new Set(String(form.get('zones')).split(',').map((zone) => zone.trim()).filter(Boolean))],
      platformTerritoryId: String(form.get('platformId')).trim() || null,
      status: form.get('status') as TerritoryStatus,
    }
    try { await save({ id: territory?.id, input }).unwrap(); close() } catch { /* shown below */ }
  }
  return <Modal title={territory ? 'Редактирование территории' : 'Новая территория'} onClose={close}>
    <form className="r-form" onSubmit={submit}>
      <div className="r-fields">
        <Field label="Регион"><input name="region" defaultValue={territory?.region} required maxLength={150} /></Field>
        <Field label="Город"><input name="city" defaultValue={territory?.city ?? ''} maxLength={150} /></Field>
        <Field label="Зоны через запятую"><input name="zones" placeholder="Ж-1, Ж-2" defaultValue={territory?.zones.join(', ')} maxLength={250} /></Field>
        <Field label="Статус"><select name="status" defaultValue={territory?.status ?? 'draft'}>
          {Object.entries(territoryLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></Field>
        <Field label="Идентификатор территории UrbanSketch.pro" wide>
          <input name="platformId" defaultValue={territory?.platformTerritoryId ?? ''} maxLength={150} />
        </Field>
      </div>
      <RequestError error={request.error} />
      <div className="r-form-actions"><Button onClick={close}>Отмена</Button>
        <Button type="submit" variant="primary" disabled={request.isLoading}>Сохранить</Button></div>
    </form>
  </Modal>
}

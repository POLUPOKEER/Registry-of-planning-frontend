export type Id = string

export interface Session {
  userId: Id
  displayName: string
  canManageRegistry: boolean
}

export type TerritoryStatus = 'draft' | 'confirmed' | 'needs_update'
export interface TerritoryInput {
  region: string
  city: string | null
  zones: string[]
  platformTerritoryId: Id | null
  status: TerritoryStatus
}
export interface Territory extends TerritoryInput {
  id: Id
}

export type DocumentType = 'МНГП' | 'РНГП' | 'СП' | 'Иное'
export type ProcessingStatus = 'idle' | 'queued' | 'processing' | 'ready' | 'failed'
export interface Revision {
  id: Id
  version: number
  approvedAt: string
  createdAt: string
  filename: string
  sourceUrl: string | null
  processing: { status: ProcessingStatus; message: string | null }
}

export interface DocumentRecord {
  id: Id
  territoryId: Id
  type: DocumentType
  title: string
  number: string
  revisions: Revision[]
}
export interface RevisionInput {
  approvedAt: string
  source: { file: File } | { url: string }
}
export type DocumentInput = RevisionInput & Pick<DocumentRecord, 'territoryId' | 'type' | 'title' | 'number'>

export interface MetricDefinition {
  key: string
  name: string
  category: string
  parameter: string
  formula: string
}

export type IndicatorStatus = 'unreviewed' | 'needs_review' | 'confirmed'
export interface IndicatorInput {
  revisionId: Id
  metricKey: string
  originalName: string
  value: number | null
  unit: string
  zone: string | null
  conditions: string
  formula: string
  status: IndicatorStatus
  source: { page: number | null; reference: string; excerpt: string }
}
export interface Indicator extends IndicatorInput {
  id: Id
}

export interface TemplateInput {
  territoryId: Id
  name: string
  items: Array<{
    indicatorId: Id
    parameter: string
    formula: string
    selectionReason: string
  }>
}
export interface TemplateItem {
  indicator: Indicator
  parameter: string
  formula: string
  selectionReason: string
}
export interface TemplateVersion {
  id: Id
  version: number
  createdAt: string
  publishedAt: string | null
  items: TemplateItem[]
}

export interface RegistryTemplate {
  id: Id
  territoryId: Id
  name: string
  ownerId: Id
  sharedWith: Id[]
  versions: TemplateVersion[]
}

export const documentTypes: DocumentType[] = ['МНГП', 'РНГП', 'СП', 'Иное']
export const territoryLabels: Record<TerritoryStatus, string> = {
  draft: 'Черновик', confirmed: 'Подтверждена', needs_update: 'Требует актуализации',
}
export const indicatorLabels: Record<IndicatorStatus, string> = {
  unreviewed: 'Не проверен', needs_review: 'Требует уточнения', confirmed: 'Подтверждён',
}
export const processingLabels: Record<ProcessingStatus, string> = {
  idle: 'Загружен', queued: 'В очереди', processing: 'Распознаётся',
  ready: 'Распознан', failed: 'Ошибка распознавания',
}

export function territoryName(territory: Territory | undefined) {
  return territory?.city || territory?.region || 'Территория не найдена'
}

export function lastRevision(doc: DocumentRecord) {
  return doc.revisions.at(-1)
}

export function findRevision(documents: DocumentRecord[], revisionId: Id) {
  for (const doc of documents) {
    const revision = doc.revisions.find((item) => item.id === revisionId)
    if (revision) return { doc, revision }
  }
  return undefined
}

export function indicatorKey(item: IndicatorInput) {
  return JSON.stringify([item.metricKey, item.zone, item.conditions.trim().toLocaleLowerCase('ru')])
}

export function formatDate(value: string) {
  const date = value.length === 10 ? new Date(value + 'T00:00:00Z') : new Date(value)
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Yekaterinburg',
  }).format(date)
}

export function formatValue(value: number | null) {
  return value == null ? '—' : new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 10 }).format(value)
}

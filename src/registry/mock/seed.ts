import type { DocumentRecord, Indicator, MetricDefinition, RegistryTemplate, Session, Territory } from '../model'

export const demoSession: Session = { userId: 'demo-admin', displayName: 'Анна Волкова', canManageRegistry: true }

export const metrics: MetricDefinition[] = [
  { key: 'living_area', name: 'Жилая обеспеченность', category: 'Жилая обеспеченность', parameter: 'livingAreaPerResident', formula: 'Площадь жилья / коэффициент' },
  { key: 'preschool', name: 'Количество мест в ДОУ', category: 'ДОУ', parameter: 'preschoolSeatsPer1000', formula: 'Население × коэффициент / 1000' },
  { key: 'schools', name: 'Количество мест в СОУ', category: 'СОУ', parameter: 'schoolSeatsPer1000', formula: 'Население × коэффициент / 1000' },
  { key: 'playgrounds', name: 'Площадь детских площадок', category: 'Детские площадки', parameter: 'playgroundAreaPerResident', formula: 'Население × коэффициент' },
  { key: 'parking', name: 'Постоянные парковки', category: 'Парковки', parameter: 'parkingSpacesPer1000', formula: 'Население × коэффициент / 1000' },
  { key: 'sports', name: 'Площадь спортивных площадок', category: 'Спортивные площадки', parameter: 'sportsAreaPerResident', formula: 'Население × коэффициент' },
  { key: 'recreation', name: 'Площадь площадок отдыха', category: 'Площадки отдыха', parameter: 'recreationAreaPerResident', formula: 'Население × коэффициент' },
  { key: 'utility', name: 'Площадь хозяйственных площадок', category: 'Хозяйственные площадки', parameter: 'utilityAreaPerResident', formula: 'Население × коэффициент' },
  { key: 'greenery', name: 'Площадь озеленения', category: 'Озеленение', parameter: 'greenAreaPerResident', formula: 'Население × коэффициент' },
]

export const seedTerritories: Territory[] = [
  { id: 'training', city: 'Учебный город', region: 'Учебный регион', zones: ['Ж-1', 'Ж-2'], platformTerritoryId: null, status: 'needs_update' },
  { id: 'ekb', city: 'Екатеринбург', region: 'Свердловская область', zones: ['Ж-2', 'ОД-1'], platformTerritoryId: null, status: 'confirmed' },
  { id: 'kazan', city: 'Казань', region: 'Республика Татарстан', zones: ['Ж-1'], platformTerritoryId: null, status: 'draft' },
  { id: 'novosib', city: 'Новосибирск', region: 'Новосибирская область', zones: ['Ж-1', 'Ж-3'], platformTerritoryId: null, status: 'draft' },
]

export const seedDocuments: DocumentRecord[] = [{
  id: 'study-document',
  territoryId: 'training',
  type: 'МНГП',
  title: 'Учебные нормативы градостроительного проектирования',
  number: 'УЧ-01',
  revisions: [
    { id: 'study-r1', version: 1, approvedAt: '2025-03-10', createdAt: '2025-03-10T10:00:00Z', filename: 'uchebny-normativ-v1.pdf', sourceUrl: null, processing: { status: 'ready', message: null } },
    { id: 'study-r2', version: 2, approvedAt: '2025-06-18', createdAt: '2025-06-18T10:00:00Z', filename: 'uchebny-normativ-v2.pdf', sourceUrl: null, processing: { status: 'ready', message: null } },
  ],
}]

export function demoIndicators(revisionId: string, version: number, confirmed = false, hasKnownSource = true): Indicator[] {
  const values = [
    { key: 'living_area', value: 30, unit: 'м² на жителя', originalName: 'Средняя обеспеченность жилой площадью' },
    { key: 'preschool', value: version === 1 ? 65 : 75, unit: 'мест на 1000 жителей', originalName: 'Обеспеченность местами в ДОУ' },
    { key: 'playgrounds', value: 0.7, unit: 'м² на жителя', originalName: 'Удельная площадь детских площадок' },
    { key: 'parking', value: 300, unit: 'машино-мест на 1000 жителей', originalName: 'Обеспеченность постоянными парковками' },
  ]
  return values.map((entry, index) => ({
    id: revisionId + ':' + entry.key,
    revisionId,
    metricKey: entry.key,
    originalName: entry.originalName,
    value: entry.value,
    unit: entry.unit,
    zone: null,
    conditions: '',
    formula: metrics.find((metric) => metric.key === entry.key)?.formula ?? '',
    status: confirmed ? 'confirmed' : !hasKnownSource || index === 1 ? 'needs_review' : 'unreviewed',
    source: hasKnownSource
      ? { page: 1, reference: 'Таблица 1, строка ' + (index + 1), excerpt: entry.originalName + ' — ' + entry.value + ' ' + entry.unit }
      : { page: null, reference: '', excerpt: '' },
  }))
}

const confirmed = demoIndicators('study-r1', 1, true)
export const seedIndicators = [...confirmed, ...demoIndicators('study-r2', 2)]

export const seedTemplates: RegistryTemplate[] = [{
  id: 'study-template',
  territoryId: 'training',
  name: 'Базовый шаблон ТЭП',
  ownerId: demoSession.userId,
  sharedWith: [],
  versions: [{
    id: 'study-template-v1',
    version: 1,
    createdAt: '2025-03-12T10:00:00Z',
    publishedAt: '2025-03-12T12:00:00Z',
    items: confirmed.map((indicator) => {
      const metric = metrics.find((item) => item.key === indicator.metricKey)!
      return { indicator, parameter: metric.parameter, formula: indicator.formula, selectionReason: '' }
    }),
  }],
}]

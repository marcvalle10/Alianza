import type { Ticket, TicketRequest } from './tickets';

export const catalogKinds = ['clients','sites','assets','projects'] as const;
export type CatalogKind = typeof catalogKinds[number];
export const catalogLabels: Record<CatalogKind,string> = {clients:'Clientes',sites:'Sucursales',assets:'Equipos',projects:'Proyectos'};
export const projectStatuses = ['Planeado','En curso','En pausa','Finalizado','Cancelado'] as const;
export type ProjectStatus = typeof projectStatuses[number];
export type DateValue = { toDate(): Date };
type Base = { id: string; tenantId: string; clientUid: string; name: string; createdAt: DateValue | null; updatedAt: DateValue | null; updatedBy: string };
export type ClientProfile = Base & { contact: string; email: string; phone: string; active: boolean };
export type Site = Base & { address: string; department: string; contact: string; active: boolean };
export type Asset = Base & { siteId: string; brand: string; model: string; serial: string; location: string; notes: string; active: boolean };
export type Project = Base & { siteId: string; description: string; leadUid: string | null; status: ProjectStatus; startAt: DateValue | null; dueAt: DateValue | null };
export type Catalog = { clients: ClientProfile[]; sites: Site[]; assets: Asset[]; projects: Project[] };
export const emptyCatalog = (): Catalog => ({clients:[],sites:[],assets:[],projects:[]});
export type CatalogRecord = ClientProfile | Site | Asset | Project;
export type CatalogLinks = { siteId: string | null; assetId: string | null; projectId: string | null };
export const emptyLinks = (): CatalogLinks => ({siteId:null,assetId:null,projectId:null});
export function hasLinks(links?: CatalogLinks) { return Boolean(links?.siteId || links?.assetId || links?.projectId); }
export function projectOpen(p: Project) { return p.status !== 'Finalizado' && p.status !== 'Cancelado'; }
export function isoDay(value?: DateValue | null) { return value?.toDate().toISOString().slice(0,10) || ''; }
export function parseDay(text: string): Date | null {
  if (!text.trim()) return null;
  const clean = text.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) throw new Error('Usa fechas con el formato AAAA-MM-DD.');
  const date = new Date(clean + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== clean) throw new Error('Revisa la fecha.');
  return date;
}
export function completion(tickets: Ticket[]) {
  const total = tickets.filter(t => t.status !== 'Cancelado').length;
  const closed = tickets.filter(t => t.status === 'Concluido').length;
  return {total,closed,percent:total ? Math.round(closed / total * 100) : 0};
}
export function recordsFor(catalog: Catalog, uid: string) {
  return {
    client: catalog.clients.find(c => c.clientUid === uid),
    sites: catalog.sites.filter(s => s.clientUid === uid && s.active),
    assets: catalog.assets.filter(a => a.clientUid === uid && a.active),
    projects: catalog.projects.filter(p => p.clientUid === uid && projectOpen(p)),
  };
}
export function catalogRequestDefaults(catalog: Catalog, uid: string, links: CatalogLinks): Partial<TicketRequest> {
  const client = catalog.clients.find(c => c.clientUid === uid);
  const site = catalog.sites.find(s => s.id === links.siteId && s.clientUid === uid);
  const asset = catalog.assets.find(a => a.id === links.assetId && a.clientUid === uid && a.siteId === site?.id);
  return { company:client?.name || '', contact:site?.contact || client?.contact || '', email:client?.email || '', phone:client?.phone || '',
    address:site?.address || '', department:site?.department || '', equipment:asset?.name || '', brand:asset?.brand || '', model:asset?.model || '',
    serial:asset?.serial || '', equipmentLocation:asset?.location || '' };
}
export function fillEmptyFields(request: TicketRequest, defaults: Partial<TicketRequest>) {
  return Object.fromEntries(Object.entries(request).map(([key,value]) => [key, value.trim() ? value : defaults[key as keyof TicketRequest] || value])) as TicketRequest;
}

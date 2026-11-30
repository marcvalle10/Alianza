import type { CatalogLinks } from './catalog';
export const roles = ['client', 'technician', 'admin'] as const;
export type Role = typeof roles[number];
export const roleNames: Record<Role, string> = { admin: 'Administrador', technician: 'Técnico', client: 'Cliente' };
export type Membership = { tenantId: string; role: Role; name: string };
export const statuses = ['Pendiente', 'Asignado', 'Programado', 'En proceso', 'En espera de material', 'En espera de autorización', 'Requiere seguimiento', 'Pendiente de conformidad', 'Concluido', 'Cancelado'] as const;
export type TicketStatus = typeof statuses[number];
export const priorities = ['Baja', 'Normal', 'Alta', 'Urgente'] as const;
export const serviceTypes = ['Instalación', 'Preventivo', 'Correctivo', 'Soporte', 'Diagnóstico', 'Garantía', 'Otro'];
export const requestFields = [
  ['company', 'Empresa / cliente', true], ['rfc', 'RFC', false], ['order', 'No. de orden / referencia', false],
  ['contact', 'Contacto responsable', true], ['phone', 'Teléfono', false], ['email', 'Correo electrónico', true],
  ['address', 'Domicilio del servicio', false], ['department', 'Área / departamento', false], ['location', 'Ubicación específica', false],
  ['equipment', 'Equipo / sistema', true], ['brand', 'Marca', false], ['model', 'Modelo', false],
  ['serial', 'No. de serie / inventario', false], ['quantity', 'Cantidad', false], ['equipmentLocation', 'Ubicación del equipo', false],
  ['description', 'Descripción de la falla, necesidad o alcance solicitado', true],
] as const;
export type RequestField = typeof requestFields[number][0];
export type TicketRequest = Record<RequestField, string> & { priority: string; serviceType: string };
export type Ticket = {
  id: string; tenantId: string; createdBy: string; assignedTo: string | null;
  clientUid?: string | null; links?: CatalogLinks; workflowVersion?: 2; visitAt?: { toDate(): Date } | null;
  lastActivityId?: string; lastActivityType?: ActivityType; cancellationReason?: string; updatedBy?: string;
  status: TicketStatus; request: TicketRequest; diagnosis: string; workDetail: string;
  result: string; finalTests: string; testReason: string;
  details?: Record<string, string>;
  createdAt: { toDate(): Date } | null; updatedAt: { toDate(): Date } | null;
  completedAt?: { toDate(): Date } | null;
};
export function blankRequest(email = ''): TicketRequest {
  return { ...Object.fromEntries(requestFields.map(([key]) => [key, ''])), email, priority: 'Normal', serviceType: 'Soporte' } as TicketRequest;
}
export function validateRequest(value: TicketRequest): string | null {
  for (const [key, label, required] of requestFields) {
    if (required && !value[key]?.trim()) return `Completa ${label}.`;
    if (typeof value[key] !== 'string' || value[key].length > 4000) return `${label}: máximo 4000 caracteres.`;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email.trim())) return 'Revisa el correo de contacto.';
  if (!priorities.some(p => p === value.priority)) return 'Selecciona una prioridad válida.';
  if (!value.serviceType || !value.serviceType.split('|').every(t => serviceTypes.includes(t))) return 'Selecciona un tipo de atención válido.';
  return null;
}
export function parseMembership(data: unknown): Membership | null {
  if (!data || typeof data !== 'object') return null;
  const m = data as Record<string, unknown>;
  return typeof m.tenantId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(m.tenantId) && roles.some(r => r === m.role)
    ? { tenantId: m.tenantId, role: m.role as Role, name: typeof m.name === 'string' ? m.name : '' } : null;
}

export type ActivityType = 'created' | 'assignment' | 'schedule' | 'status' | 'client' | 'edit' | 'catalog';
export const activityLabels: Record<ActivityType, string> = {
  created: 'Solicitud registrada', assignment: 'Asignación actualizada', schedule: 'Visita actualizada',
  status: 'Cambio de estado', client: 'Cliente responsable asignado', edit: 'Expediente actualizado', catalog: 'Vínculos de catálogo actualizados',
};
export type TicketActivity = {
  id: string; type: ActivityType; actorUid: string; actorRole: Role; at: Ticket['createdAt'];
  status: TicketStatus; assignedTo: string | null; clientUid: string | null;
  visitAt: Ticket['visitAt']; cancellationReason: string; links?: CatalogLinks;
};
export const dashboardStatuses = ['Pendiente', 'En proceso', 'Concluido', 'Requiere seguimiento'] as const;
export function statusGroup(status: TicketStatus): string {
  if (['Pendiente', 'Asignado', 'Programado'].includes(status)) return 'Pendiente';
  if (['En espera de material', 'En espera de autorización', 'Requiere seguimiento'].includes(status)) return 'Requiere seguimiento';
  if (status === 'Pendiente de conformidad') return 'En proceso';
  return status;
}
export function clientOwner(ticket: Ticket) { return ticket.clientUid === undefined ? ticket.createdBy : ticket.clientUid; }
export function isTerminal(ticket: Ticket) { return ticket.status === 'Concluido' || ticket.status === 'Cancelado'; }
export function canSign(ticket: Ticket) { return ticket.status === 'Pendiente de conformidad' || ticket.status === 'Concluido'; }
export function filesLocked(ticket: Ticket) { return canSign(ticket) || ticket.status === 'Cancelado'; }
export function allowedTransitions(ticket: Ticket, role: Role, signed: boolean, bothSigned: boolean): TicketStatus[] {
  if (ticket.status === 'Concluido' || ticket.status === 'Cancelado') return [ticket.status];
  if (ticket.status === 'Pendiente de conformidad') {
    return [ticket.status, ...(role === 'admin' && bothSigned ? ['Concluido' as const] : []),
      ...(role === 'admin' && !signed ? ['En proceso' as const, 'Cancelado' as const] : [])];
  }
  if (role === 'client') return [ticket.status];
  const links: Partial<Record<TicketStatus, TicketStatus[]>> = {
    Pendiente: ['Asignado'], Asignado: ['Programado', 'En proceso', 'Pendiente'],
    Programado: ['Asignado', 'En proceso'], 'En proceso': ['En espera de material','En espera de autorización','Requiere seguimiento','Pendiente de conformidad'],
    'En espera de material': ['En proceso','Requiere seguimiento'],
    'En espera de autorización': ['En proceso','Requiere seguimiento'],
    'Requiere seguimiento': ['Programado','En proceso','Pendiente de conformidad'],
  };
  return [ticket.status, ...(links[ticket.status] || []).filter(x => role === 'admin' || !['Pendiente','Asignado','Programado'].includes(x)), ...(role === 'admin' ? ['Cancelado' as const] : [])];
}
export function localVisitText(value: Ticket['visitAt']): string {
  if (!value) return '';
  const d = value.toDate(), pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function parseVisit(value: string): Date | null {
  if (!value.trim()) return null;
  const clean = value.trim().replace(' ', 'T');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)) throw new Error('Usa la fecha y hora AAAA-MM-DD HH:mm.');
  const d = new Date(clean);
  if (Number.isNaN(d.getTime()) || localVisitText({ toDate: () => d }) !== clean) throw new Error('La fecha u hora no es válida.');
  return d;
}
export function upcomingVisits(items: Ticket[]) {
  return items.filter(t => t.visitAt && !isTerminal(t)).sort((a,b) => a.visitAt!.toDate().getTime() - b.visitAt!.toDate().getTime());
}

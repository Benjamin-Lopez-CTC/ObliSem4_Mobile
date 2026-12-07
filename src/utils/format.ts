// Utilidades de formato en español para fechas, rangos y tamaños de archivo

export function formatShortDate(iso?: string | null): string {
  if (!iso) return 'Sin fecha';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Sin fecha';

  return date.toLocaleDateString('es-UY', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Sin fecha';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Sin fecha';

  return date.toLocaleString('es-UY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(dateOnly?: string | null): string {
  if (!dateOnly) return '—';
  // Evita desfases de zona horaria parseando YYYY-MM-DD como fecha local
  const parts = dateOnly.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateOnly;
  const local = new Date(parts[0], parts[1] - 1, parts[2]);
  return local.toLocaleDateString('es-UY', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatDateRange(start?: string | null, end?: string | null): string {
  if (!start && !end) return 'Sin fechas';
  return `${formatDateOnly(start)} → ${formatDateOnly(end)}`;
}

export function formatTodayPill(): string {
  return new Date().toLocaleDateString('es-UY', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function toDateOnlyString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

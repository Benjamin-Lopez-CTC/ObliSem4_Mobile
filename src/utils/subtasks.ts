// Parser en cliente para la creación rápida de subtareas con prefijo "-T"
export function parseSubtasksInput(raw: string): string[] {
  if (!raw || !raw.trim()) {
    return [];
  }

  return raw
    .split('-T')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

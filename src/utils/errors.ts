// Manejo unificado de los dos formatos de error de ObliSem4Api:
// 1) ValidationProblemDetails JSON (400)
// 2) Mensajes en texto plano en español (400, 401, 403, 404, 409, 500)

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function parseApiErrorMessage(raw: string, fallback: string): string {
  if (!raw || !raw.trim()) {
    return fallback;
  }

  const trimmed = raw.trim();

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        title?: string;
        errors?: Record<string, string[]>;
      };

      if (parsed.errors && typeof parsed.errors === 'object') {
        const list: string[] = [];
        for (const messages of Object.values(parsed.errors)) {
          if (Array.isArray(messages)) {
            for (const msg of messages) {
              if (typeof msg === 'string' && msg.trim()) {
                list.push(msg.trim());
              }
            }
          }
        }
        if (list.length > 0) {
          return list.join(' ');
        }
      }

      if (parsed.title && parsed.title.trim()) {
        return parsed.title.trim();
      }
    } catch {
      // Si no es JSON válido, devolver texto plano
    }
  }

  return trimmed.replace(/^"|"$/g, '');
}

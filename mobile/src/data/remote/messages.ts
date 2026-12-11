import { isApiError } from './errors.ts';

/** Spanish copy for each failure kind, shared by screens. */
export function describeApiError(error: unknown): string {
  if (!isApiError(error)) return 'Ocurrió un error inesperado.';
  switch (error.kind) {
    case 'config':
      return 'Configura EXPO_PUBLIC_API_URL en mobile/.env.';
    case 'no-session':
      return 'Inicia sesión para continuar.';
    case 'network':
      return 'Sin conexión a Internet. Revisa tu red e inténtalo de nuevo.';
    case 'timeout':
      return 'El servidor tardó demasiado en responder. Inténtalo de nuevo.';
    case 'cancelled':
      return 'La solicitud fue cancelada.';
    case 'unavailable':
      return 'El servidor no está disponible. Inténtalo más tarde.';
    case 'invalid-response':
      return 'El servidor devolvió una respuesta inesperada.';
    case 'http':
      return error.mensaje || 'No se pudo completar la operación.';
  }
}

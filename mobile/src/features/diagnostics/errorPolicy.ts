import { isApiError, type ApiErrorDetail } from '../../data/remote/errors.ts';

export type ClassifiedErrorCategory =
  | 'no-internet'
  | 'server-unavailable'
  | 'invalid-response'
  | 'invalid-credentials'
  | 'session-invalid'
  | 'forbidden'
  | 'not-found'
  | 'version-conflict'
  | 'validation'
  | 'config'
  | 'cancelled'
  | 'unknown';

export type ClassifiedApiError = {
  category: ClassifiedErrorCategory;
  title: string;
  message: string;
  status?: number;
  code?: string;
  detalles: ApiErrorDetail[];
  /** True when the error is a communication/backend outage rather than a business rejection. */
  isOutage: boolean;
  /** True when local cached data and its timestamp must stay untouched. */
  preserveLocalData: boolean;
  /** True ONLY for 401 SESION_INVALIDA / SESION_EXPIRADA. Never true for outages or 422. */
  clearSession: boolean;
  /** True when offering a retry action makes sense. */
  retryable: boolean;
};

export type ErrorClassificationContext = {
  /** Whether the device currently has Internet connectivity (from expo-network). */
  deviceOnline?: boolean | null;
};

const SESSION_INVALID_CODES = new Set(['SESION_INVALIDA', 'SESION_EXPIRADA']);

/**
 * Classifies any API or network failure according to the contract table in issue #1:
 * - Distinguishes "Sin Internet" (device offline) from "Servidor no disponible" (Internet active
 *   but FastAPI unreachable, timeout 8s, or 5xx) and "Respuesta inesperada" (malformed body).
 * - Maps 401, 403, 404, 409, 422 and 5xx without confusing an outage with an invalid session
 *   or confusing a validation/conflict error with a backend outage.
 */
export function classifyApiError(
  error: unknown,
  context: ErrorClassificationContext = {},
): ClassifiedApiError {
  if (!isApiError(error)) {
    return {
      category: 'unknown',
      title: 'Error inesperado',
      message: 'Ocurrió un error inesperado. Se conservan los datos guardados.',
      detalles: [],
      isOutage: false,
      preserveLocalData: true,
      clearSession: false,
      retryable: true,
    };
  }

  switch (error.kind) {
    case 'config':
      return {
        category: 'config',
        title: 'Configuración pendiente',
        message: 'Configura EXPO_PUBLIC_API_URL en mobile/.env.',
        detalles: [],
        isOutage: false,
        preserveLocalData: true,
        clearSession: false,
        retryable: false,
      };
    case 'cancelled':
      return {
        category: 'cancelled',
        title: 'Solicitud cancelada',
        message: 'La solicitud fue cancelada.',
        detalles: [],
        isOutage: false,
        preserveLocalData: true,
        clearSession: false,
        retryable: false,
      };
    case 'no-session':
      return {
        category: 'session-invalid',
        title: 'Sesión requerida',
        message: 'Inicia sesión para continuar.',
        status: 401,
        code: 'SESION_INVALIDA',
        detalles: [],
        isOutage: false,
        preserveLocalData: true,
        clearSession: true,
        retryable: false,
      };
    case 'network':
      // Internet active + failed request to FastAPI means backend unavailable (P09).
      if (context.deviceOnline === true) {
        return {
          category: 'server-unavailable',
          title: 'Servidor no disponible',
          message: 'Hay conexión a Internet, pero el servidor no responde. Inténtalo de nuevo.',
          code: 'SERVIDOR_NO_DISPONIBLE',
          detalles: [],
          isOutage: true,
          preserveLocalData: true,
          clearSession: false,
          retryable: true,
        };
      }
      return {
        category: 'no-internet',
        title: 'Sin Internet',
        message: 'No hay conexión a Internet. Puedes seguir consultando los datos guardados.',
        code: 'SIN_INTERNET',
        detalles: [],
        isOutage: true,
        preserveLocalData: true,
        clearSession: false,
        retryable: true,
      };
    case 'timeout':
      return {
        category: 'server-unavailable',
        title: 'Servidor no disponible',
        message: 'El servidor tardó más de 8 segundos en responder. Inténtalo de nuevo.',
        code: 'TIEMPO_AGOTADO',
        detalles: [],
        isOutage: true,
        preserveLocalData: true,
        clearSession: false,
        retryable: true,
      };
    case 'unavailable':
      return {
        category: 'server-unavailable',
        title: 'Servidor no disponible',
        message:
          error.codigo === 'ERROR_INTERNO'
            ? 'El servidor informó un error interno. Inténtalo de nuevo más tarde.'
            : 'El servidor no está disponible en este momento. Inténtalo de nuevo.',
        status: error.status,
        code: error.codigo ?? 'SERVICIO_NO_DISPONIBLE',
        detalles: error.detalles,
        isOutage: true,
        preserveLocalData: true,
        clearSession: false,
        retryable: true,
      };
    case 'invalid-response':
      return {
        category: 'invalid-response',
        title: 'Respuesta inesperada',
        message: 'El servidor devolvió una respuesta inesperada. Se conservan los datos guardados.',
        status: error.status,
        code: 'RESPUESTA_INESPERADA',
        detalles: [],
        isOutage: true,
        preserveLocalData: true,
        clearSession: false,
        retryable: true,
      };
    case 'http':
      return classifyHttpBusinessError(error.status, error.codigo, error.mensaje, error.detalles);
  }
}

function classifyHttpBusinessError(
  status: number | undefined,
  code: string | undefined,
  mensaje: string | undefined,
  detalles: ApiErrorDetail[],
): ClassifiedApiError {
  if (status === 401 && code === 'CREDENCIALES_INVALIDAS') {
    return {
      category: 'invalid-credentials',
      title: 'Credenciales incorrectas',
      message: 'Correo o contraseña incorrectos.',
      status,
      code,
      detalles,
      isOutage: false,
      preserveLocalData: true,
      clearSession: false,
      retryable: false,
    };
  }
  if (status === 401 && code !== undefined && SESSION_INVALID_CODES.has(code)) {
    return {
      category: 'session-invalid',
      title: code === 'SESION_EXPIRADA' ? 'Sesión vencida' : 'Sesión no válida',
      message: mensaje || 'Tu sesión ya no es válida. Inicia sesión nuevamente.',
      status,
      code,
      detalles,
      isOutage: false,
      preserveLocalData: true,
      clearSession: true,
      retryable: false,
    };
  }
  if (status === 403 || code === 'PERMISO_DENEGADO') {
    return {
      category: 'forbidden',
      title: 'Permiso denegado',
      message: mensaje || 'Tu cuenta no tiene permiso para realizar esta operación.',
      status,
      code: code ?? 'PERMISO_DENEGADO',
      detalles,
      isOutage: false,
      preserveLocalData: true,
      clearSession: false,
      retryable: false,
    };
  }
  if (status === 404 || code === 'TORNEO_NO_ENCONTRADO' || code === 'PARTIDO_NO_ENCONTRADO') {
    return {
      category: 'not-found',
      title: 'Recurso no disponible',
      message: mensaje || 'El recurso solicitado ya no está disponible.',
      status,
      code: code ?? 'TORNEO_NO_ENCONTRADO',
      detalles,
      isOutage: false,
      preserveLocalData: code !== 'TORNEO_NO_ENCONTRADO',
      clearSession: false,
      retryable: false,
    };
  }
  if (status === 409 || code === 'CONFLICTO_VERSION') {
    return {
      category: 'version-conflict',
      title: 'Conflicto de versión',
      message: mensaje || 'El partido cambió en el servidor. Actualiza el detalle antes de reintentar.',
      status,
      code: code ?? 'CONFLICTO_VERSION',
      detalles,
      isOutage: false,
      preserveLocalData: true,
      clearSession: false,
      retryable: true,
    };
  }
  if (status === 422 || code === 'VALIDACION') {
    return {
      category: 'validation',
      title: 'Revisa los datos',
      message: mensaje || 'Corrige los datos enviados e inténtalo de nuevo.',
      status,
      code: code ?? 'VALIDACION',
      detalles,
      isOutage: false,
      preserveLocalData: true,
      clearSession: false,
      retryable: false,
    };
  }
  return {
    category: 'unknown',
    title: 'Operación no completada',
    message: mensaje || 'No se pudo completar la operación.',
    status,
    code,
    detalles,
    isOutage: false,
    preserveLocalData: true,
    clearSession: false,
    retryable: true,
  };
}

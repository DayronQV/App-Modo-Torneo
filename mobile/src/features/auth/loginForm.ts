import { isApiError } from '../../data/remote/errors.ts';
import { describeApiError } from '../../data/remote/messages.ts';

export type LoginFields = 'correo' | 'contrasena';

export type LoginFormErrors = {
  fields: Partial<Record<LoginFields, string>>;
  /** Message not tied to a field (wrong credentials, network, server). */
  general?: string;
};

export const INVALID_CREDENTIALS_MESSAGE = 'Credenciales incorrectas.';

export function validateLogin(values: { correo: string; contrasena: string }): LoginFormErrors {
  const fields: LoginFormErrors['fields'] = {};
  if (!values.correo.trim()) fields.correo = 'Escribe tu correo electrónico.';
  else if (!/^\S+@\S+\.\S+$/.test(values.correo.trim())) fields.correo = 'Escribe un correo válido.';
  if (!values.contrasena) fields.contrasena = 'Escribe tu contraseña.';
  return { fields };
}

export function hasErrors(errors: LoginFormErrors): boolean {
  return Boolean(errors.general) || Object.keys(errors.fields).length > 0;
}

/** Maps an API failure to form messages. Same copy for wrong email or password. */
export function loginErrorToForm(error: unknown): LoginFormErrors {
  if (isApiError(error) && error.kind === 'http') {
    if (error.codigo === 'CREDENCIALES_INVALIDAS') {
      return { fields: {}, general: error.mensaje || INVALID_CREDENTIALS_MESSAGE };
    }
    if (error.codigo === 'VALIDACION') {
      const fields: LoginFormErrors['fields'] = {};
      for (const detail of error.detalles) {
        // The server may send nested paths such as "body.correo".
        const name = detail.campo.split('.').pop();
        if ((name === 'correo' || name === 'contrasena') && !fields[name]) fields[name] = detail.motivo;
      }
      if (Object.keys(fields).length > 0) return { fields };
      return { fields: {}, general: error.mensaje || describeApiError(error) };
    }
  }
  return { fields: {}, general: describeApiError(error) };
}

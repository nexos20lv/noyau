export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorBody(code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  return { error };
}

export function notFound(message = 'Ressource introuvable.') {
  return new AppError(404, 'not_found', message);
}

export function validationError(message = 'Données invalides.', details) {
  return new AppError(422, 'validation_error', message, details);
}

export function conflict(code, message) {
  return new AppError(409, code, message);
}

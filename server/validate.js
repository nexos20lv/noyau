import { validationError } from './errors.js';

export function zodDetails(error) {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

export function parseWith(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw validationError('Données invalides.', zodDetails(result.error));
  }
  return result.data;
}

export function parseId(raw, label = 'Ressource') {
  const value = Number(raw);
  if (!/^\d+$/.test(String(raw)) || !Number.isSafeInteger(value) || value <= 0) {
    throw validationError(`${label} : identifiant invalide.`, [{ path: 'id', message: 'Entier positif attendu.' }]);
  }
  return value;
}

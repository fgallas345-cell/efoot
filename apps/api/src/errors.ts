export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, code?: string) => new HttpError(400, msg, code);
export const unauthorized = (msg = 'Connexion requise') => new HttpError(401, msg, 'unauthorized');
export const forbidden = (msg = 'Action réservée à l’organisateur', code = 'forbidden') => new HttpError(403, msg, code);
export const notFound = (msg = 'Introuvable') => new HttpError(404, msg, 'not_found');
/** Demande une confirmation explicite : le client renvoie la requête avec force=true */
export const needsConfirmation = (msg: string) => new HttpError(409, msg, 'needs_confirmation');
export const tooMany = (msg = 'Trop de tentatives, réessayez dans une minute') => new HttpError(429, msg, 'rate_limited');

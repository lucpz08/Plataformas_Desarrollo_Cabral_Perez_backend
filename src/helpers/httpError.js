class HttpError extends Error {
    constructor(status, message, field = null) {
        super(message);
        this.status = status;
        this.field = field;
    }
}

exports.HttpError = HttpError;

exports.badRequest = (message, field) => new HttpError(400, message, field);
exports.unauthorized = (message = 'No autorizado') => new HttpError(401, message);
exports.forbidden = (message = 'No tenés permiso para realizar esta acción') => new HttpError(403, message);
exports.notFound = (message = 'El recurso no existe o ha dejado de existir') => new HttpError(404, message);
exports.conflict = (message, field) => new HttpError(409, message, field);

const { HttpError } = require('../helpers/httpError');

exports.errorHandler = (error, req, res, next) => {
    if (error instanceof HttpError) {
        return res.status(error.status).json({
            success: false,
            message: error.message,
            ...(error.field ? { field: error.field } : {})
        });
    }

    if (error.type === 'entity.parse.failed') {
        return res.status(400).json({ success: false, message: 'El cuerpo de la petición no es un JSON válido' });
    }

    console.log(error);
    res.status(500).json({ success: false, message: 'Error interno del servidor' });
}

const userModel = require('../models/userModel');
const { ROLES } = require('../helpers/constants');
const { isOutdated, readBearer, verifyAccessToken } = require('../helpers/tokenHelper');

const authenticate = async (token) => {
    const decodedToken = verifyAccessToken(token);
    const user = await userModel.findAuthById(decodedToken.ID);
    if (!user) return { status: 401, message: 'La cuenta ya no existe' };
    if (user.status !== 'activo') return { status: 403, message: 'Tu cuenta está suspendida', code: 'ACCOUNT_SUSPENDED' };
    if (isOutdated(decodedToken, user.tokenVersion)) {
        return { status: 401, message: 'Tu contraseña cambió. Iniciá sesión de nuevo.' };
    }
    return { user: { id: user.id, displayName: user.displayName, role: user.role } };
}

exports.requireAuth = async (req, res, next) => {
    const { token, error } = readBearer(req);
    if (error) {
        return res.status(401).json({ success: false, message: error });
    }

    try {
        const result = await authenticate(token);
        if (!result.user) {
            return res.status(result.status).json({ success: false, message: result.message, code: result.code });
        }
        req.user = result.user;
        next();
    } catch (error) {
        const message = error.name === 'TokenExpiredError' ? 'El token de autenticación expiró' : 'Token de autenticación inválido';
        return res.status(401).json({ success: false, message, code: error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID' });
    }
};

exports.optionalAuth = async (req, res, next) => {
    const { token } = readBearer(req);
    if (token) {
        try {
            const result = await authenticate(token);
            if (result.user) req.user = result.user;
        } catch (error) {
            req.user = undefined;
        }
    }
    next();
};

exports.requireAdmin = (req, res, next) => {
    if (req.user?.role !== ROLES.ADMIN) {
        return res.status(403).json({ success: false, message: 'Solo un administrador puede realizar esta acción' });
    }
    next();
};

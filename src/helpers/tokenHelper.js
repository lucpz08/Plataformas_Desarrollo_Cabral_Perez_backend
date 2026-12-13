const jwt = require('jsonwebtoken');

const buildPayload = (user, version) => ({ ID: user.id, nombre: user.displayName, role: user.role, version });

exports.createTokens = (user, version = 0) => {
    const payload = buildPayload(user, version);
    return {
        accessToken: jwt.sign(payload, process.env.JWT_ACCESS_TOKEN_SECRET, {
            expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRES_IN || '15m'
        }),
        refreshToken: jwt.sign(payload, process.env.JWT_REFRESH_TOKEN_SECRET, {
            expiresIn: process.env.JWT_REFRESH_TOKEN_EXPIRES_IN || '7d'
        })
    };
}

exports.createAccessToken = (user, version = 0) => jwt.sign(buildPayload(user, version), process.env.JWT_ACCESS_TOKEN_SECRET, {
    expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRES_IN || '15m'
});

exports.verifyAccessToken = (token) => jwt.verify(token, process.env.JWT_ACCESS_TOKEN_SECRET);

exports.verifyRefreshToken = (token) => jwt.verify(token, process.env.JWT_REFRESH_TOKEN_SECRET);

exports.isOutdated = (decodedToken, tokenVersion) => (decodedToken.version ?? 0) !== tokenVersion;

exports.readBearer = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return { error: 'Token de autenticación no proporcionado' };
    const [bearer, token] = authHeader.split(' ');
    if (bearer !== 'Bearer' || !token) return { error: 'Formato de token no válido' };
    return { token };
}

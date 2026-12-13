const jwt = require('jsonwebtoken');

const buildPayload = (user) => ({ ID: user.id, nombre: user.displayName, role: user.role });

exports.createTokens = (user) => {
    const payload = buildPayload(user);
    return {
        accessToken: jwt.sign(payload, process.env.JWT_ACCESS_TOKEN_SECRET, {
            expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRES_IN || '15m'
        }),
        refreshToken: jwt.sign(payload, process.env.JWT_REFRESH_TOKEN_SECRET, {
            expiresIn: process.env.JWT_REFRESH_TOKEN_EXPIRES_IN || '7d'
        })
    };
}

exports.createAccessToken = (user) => jwt.sign(buildPayload(user), process.env.JWT_ACCESS_TOKEN_SECRET, {
    expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRES_IN || '15m'
});

exports.verifyAccessToken = (token) => jwt.verify(token, process.env.JWT_ACCESS_TOKEN_SECRET);

exports.verifyRefreshToken = (token) => jwt.verify(token, process.env.JWT_REFRESH_TOKEN_SECRET);

exports.isIssuedBefore = (decodedToken, changedAt) => {
    if (!changedAt) return false;
    return decodedToken.iat < Math.floor(new Date(changedAt).getTime() / 1000);
}

exports.readBearer = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return { error: 'Token de autenticación no proporcionado' };
    const [bearer, token] = authHeader.split(' ');
    if (bearer !== 'Bearer' || !token) return { error: 'Formato de token no válido' };
    return { token };
}

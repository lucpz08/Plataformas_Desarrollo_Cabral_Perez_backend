const userModel = require('../models/userModel');
const { PASSWORD_MIN_LENGTH, PROVINCES } = require('../helpers/constants');
const { badRequest, conflict, forbidden, unauthorized } = require('../helpers/httpError');
const { createAccessToken, createTokens, isOutdated, readBearer, verifyRefreshToken } = require('../helpers/tokenHelper');
const { isBlank, isEmail, isValidUsername, normalizeEmail, normalizeUsername, text } = require('../helpers/validation');

const INVALID_CREDENTIALS = 'El email o la contraseña son incorrectos.';

const validateRegister = ({ email, password, displayName, username, province }) => {
    if (!isEmail(email)) throw badRequest('Ingresá un email válido.', 'email');
    if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
        throw badRequest(`La contraseña tiene que tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`, 'password');
    }
    if (text(displayName).length < 3) throw badRequest('El nombre tiene que tener al menos 3 caracteres.', 'displayName');
    if (!isValidUsername(username)) {
        throw badRequest('Usá de 3 a 20 caracteres: minúsculas, números, punto o guion bajo.', 'username');
    }
    if (!PROVINCES.includes(province)) throw badRequest('Elegí tu provincia.', 'province');
}

exports.register = async (req, res) => {
    const body = req.body ?? {};
    validateRegister(body);

    const email = normalizeEmail(body.email);
    const username = normalizeUsername(body.username);
    if (await userModel.existsEmail(email)) throw conflict('Ya existe una cuenta con ese email.', 'email');
    if (await userModel.existsUsername(username)) throw conflict('Ese nombre de usuario ya está en uso.', 'username');

    const ID = await userModel.create({
        email,
        password: body.password,
        displayName: text(body.displayName),
        username,
        province: body.province,
        city: text(body.city)
    });
    const user = await userModel.findPublicById(ID);

    res.status(201).json({
        success: true,
        message: 'Usuario registrado correctamente',
        user,
        ...createTokens(user)
    });
}

exports.login = async (req, res) => {
    const { email, password } = req.body ?? {};
    if (isBlank(email) || isBlank(password)) throw badRequest('Ingresá tu email y tu contraseña.');

    const account = await userModel.findByEmail(normalizeEmail(email));
    if (!account || !(await userModel.checkPassword(String(password), account.password))) {
        throw unauthorized(INVALID_CREDENTIALS);
    }
    if (account.status !== 'activo') {
        throw forbidden('Tu cuenta está suspendida. Contactá al equipo de Riolup para más información.');
    }

    await userModel.touchLastLogin(account.id);
    const user = await userModel.findPublicById(account.id);

    res.json({
        success: true,
        message: 'Inicio de sesión exitoso',
        user,
        ...createTokens(user, account.tokenVersion)
    });
}

exports.refreshToken = async (req, res) => {
    const { token, error } = readBearer(req);
    if (error) throw unauthorized(error);

    let decodedToken;
    try {
        decodedToken = verifyRefreshToken(token);
    } catch (verifyError) {
        throw unauthorized('El refresh token es inválido o expiró. Iniciá sesión de nuevo.');
    }

    const user = await userModel.findPublicById(decodedToken.ID);
    if (!user) throw unauthorized('La cuenta ya no existe.');
    if (user.status !== 'activo') throw forbidden('Tu cuenta está suspendida.');
    const auth = await userModel.findAuthById(user.id);
    if (isOutdated(decodedToken, auth.tokenVersion)) {
        throw unauthorized('Tu contraseña cambió. Iniciá sesión de nuevo.');
    }

    res.json({ success: true, accessToken: createAccessToken(user, auth.tokenVersion) });
}

exports.me = async (req, res) => {
    const user = await userModel.findPublicById(req.user.id);
    res.json({ success: true, user });
}

exports.usernameAvailable = async (req, res) => {
    const username = normalizeUsername(req.query.username);
    if (!isValidUsername(username)) {
        return res.json({ success: true, available: false, reason: 'invalid' });
    }
    res.json({ success: true, available: !(await userModel.existsUsername(username)) });
}

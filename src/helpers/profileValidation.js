const userModel = require('../models/userModel');
const { PROFILE_BIO_MAX_LENGTH, PROVINCES } = require('./constants');
const { badRequest, conflict } = require('./httpError');
const { isEmail, isValidUsername, normalizeEmail, normalizeUsername, text } = require('./validation');

const DISPLAY_NAME_MIN = 3;
const DISPLAY_NAME_MAX = 40;
const CITY_MAX = 60;
const AVATAR_URL_MAX = 500;

const isValidUrl = (value) => {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:';
    } catch (error) {
        return false;
    }
}

exports.normalizeProfile = (body) => ({
    displayName: text(body.displayName),
    username: normalizeUsername(body.username),
    email: normalizeEmail(body.email),
    bio: text(body.bio),
    province: body.province || null,
    city: text(body.city),
    avatarUrl: text(body.avatarUrl) || null
});

exports.validateProfile = async (userId, data) => {
    if (data.displayName.length < DISPLAY_NAME_MIN || data.displayName.length > DISPLAY_NAME_MAX) {
        throw badRequest(`Ingresá un nombre de ${DISPLAY_NAME_MIN} a ${DISPLAY_NAME_MAX} caracteres.`, 'displayName');
    }
    if (!isValidUsername(data.username)) {
        throw badRequest('Usá de 3 a 20 caracteres: minúsculas, números, punto o guion bajo.', 'username');
    }
    if (await userModel.existsUsername(data.username, userId)) throw conflict('Ese nombre de usuario ya está en uso.', 'username');
    if (!isEmail(data.email)) throw badRequest('Ingresá un email válido.', 'email');
    if (await userModel.existsEmail(data.email, userId)) throw conflict('Ya existe una cuenta con ese email.', 'email');
    if (data.bio.length > PROFILE_BIO_MAX_LENGTH) throw badRequest(`La bio admite hasta ${PROFILE_BIO_MAX_LENGTH} caracteres.`, 'bio');
    if (data.province && !PROVINCES.includes(data.province)) throw badRequest('Elegí una provincia válida.', 'province');
    if (data.city.length > CITY_MAX) throw badRequest(`La ciudad admite hasta ${CITY_MAX} caracteres.`, 'city');
    if (data.avatarUrl && (data.avatarUrl.length > AVATAR_URL_MAX || !isValidUrl(data.avatarUrl))) {
        throw badRequest('Ingresá una URL que empiece con http:// o https://', 'avatarUrl');
    }
}

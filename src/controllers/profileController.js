const claimModel = require('../models/claimModel');
const collectionModel = require('../models/collectionModel');
const listingModel = require('../models/listingModel');
const reviewModel = require('../models/reviewModel');
const userModel = require('../models/userModel');
const { OPEN_LISTING_STATUSES, PASSWORD_MIN_LENGTH, PROFILE_BIO_MAX_LENGTH, PROVINCES, ROLES } = require('../helpers/constants');
const { badRequest, conflict, notFound } = require('../helpers/httpError');
const { createTokens } = require('../helpers/tokenHelper');
const { isEmail, isValidUsername, normalizeEmail, normalizeUsername, text } = require('../helpers/validation');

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

const normalizeProfile = (body) => ({
    displayName: text(body.displayName),
    username: normalizeUsername(body.username),
    email: normalizeEmail(body.email),
    bio: text(body.bio),
    province: body.province || null,
    city: text(body.city),
    avatarUrl: text(body.avatarUrl) || null
});

const validateProfile = async (userId, data) => {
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

exports.show = async (req, res) => {
    const user = await userModel.findProfileById(req.params.ID);
    if (!user) throw notFound('No encontramos este perfil');

    const viewer = req.user;
    const isOwn = viewer?.id === user.id;
    const canSeeAll = isOwn || viewer?.role === ROLES.ADMIN;
    const hidden = user.status !== 'activo' && !canSeeAll;

    const [listings, collection, reviews, completedTransactions] = await Promise.all([
        listingModel.findByUser(user.id),
        collectionModel.findByUser(user.id),
        reviewModel.findForReviewee(user.id),
        claimModel.countCompletedForUser(user.id)
    ]);
    const activeListings = listings.filter((listing) => OPEN_LISTING_STATUSES.includes(listing.status));
    const pastListings = listings.filter((listing) => !OPEN_LISTING_STATUSES.includes(listing.status));

    res.json({
        success: true,
        result: {
            user,
            hidden,
            activeListings: hidden ? [] : activeListings,
            pastListings: canSeeAll ? pastListings : [],
            collection: hidden ? [] : collection.map(({ notes, ...item }) => (isOwn ? { ...item, notes } : item)),
            reviews: hidden ? [] : reviews,
            stats: {
                rating: user.rating,
                completedTransactions,
                activeListings: activeListings.length,
                cards: collection.reduce((sum, item) => sum + item.quantity, 0)
            }
        }
    });
}

exports.myClaims = async (req, res) => {
    const claims = await claimModel.findByClaimant(req.user.id);
    const listings = await listingModel.findDetailedByIds([...new Set(claims.map((claim) => claim.listingId))]);
    const results = claims.map((claim) => ({
        ...claim,
        listing: listings.find((listing) => listing.id === claim.listingId) ?? null
    }));
    res.json({ success: true, results });
}

exports.update = async (req, res) => {
    const data = normalizeProfile(req.body ?? {});
    await validateProfile(req.user.id, data);
    await userModel.updateProfile(req.user.id, data);
    res.json({ success: true, message: 'Perfil actualizado', user: await userModel.findPublicById(req.user.id) });
}

exports.changePassword = async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    const passwordHash = await userModel.findPasswordById(req.user.id);
    if (typeof currentPassword !== 'string' || !(await userModel.checkPassword(currentPassword, passwordHash))) {
        throw badRequest('La contraseña actual no es correcta.', 'currentPassword');
    }
    if (typeof newPassword !== 'string' || newPassword.length < PASSWORD_MIN_LENGTH) {
        throw badRequest(`Usá al menos ${PASSWORD_MIN_LENGTH} caracteres.`, 'newPassword');
    }
    if (newPassword === currentPassword) {
        throw badRequest('La nueva contraseña tiene que ser distinta a la actual.', 'newPassword');
    }

    await userModel.updatePassword(req.user.id, newPassword);
    const user = await userModel.findPublicById(req.user.id);
    res.json({ success: true, message: 'Contraseña actualizada', ...createTokens(user) });
}

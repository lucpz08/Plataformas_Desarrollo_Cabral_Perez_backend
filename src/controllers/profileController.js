const claimModel = require('../models/claimModel');
const collectionModel = require('../models/collectionModel');
const listingModel = require('../models/listingModel');
const reviewModel = require('../models/reviewModel');
const userModel = require('../models/userModel');
const { OPEN_LISTING_STATUSES, PASSWORD_MIN_LENGTH, ROLES } = require('../helpers/constants');
const { badRequest, notFound } = require('../helpers/httpError');
const { normalizeProfile, validateProfile } = require('../helpers/profileValidation');
const { createTokens } = require('../helpers/tokenHelper');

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
    const [user, auth] = await Promise.all([userModel.findPublicById(req.user.id), userModel.findAuthById(req.user.id)]);
    res.json({ success: true, message: 'Contraseña actualizada', ...createTokens(user, auth.tokenVersion) });
}

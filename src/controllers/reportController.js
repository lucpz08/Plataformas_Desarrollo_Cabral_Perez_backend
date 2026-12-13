const listingModel = require('../models/listingModel');
const reportModel = require('../models/reportModel');
const { MODERATION_REASON_MIN_LENGTH, OPEN_LISTING_STATUSES, REPORT_DETAILS_MAX_LENGTH, REPORT_REASONS } = require('../helpers/constants');
const { badRequest, conflict, notFound } = require('../helpers/httpError');
const { text } = require('../helpers/validation');

exports.store = async (req, res) => {
    const userId = req.user.id;
    const listing = await listingModel.find(req.params.ID);
    if (!listing) throw notFound('La publicación ya no existe.');
    if (listing.userId === userId) throw badRequest('No podés denunciar tu propia publicación.');
    if (!OPEN_LISTING_STATUSES.includes(listing.status)) throw conflict('La publicación ya no está activa.');

    const body = req.body ?? {};
    if (!REPORT_REASONS.includes(body.reason)) throw badRequest('Elegí un motivo.', 'reason');
    const details = text(body.details);
    if (details.length > REPORT_DETAILS_MAX_LENGTH) throw badRequest(`Máximo ${REPORT_DETAILS_MAX_LENGTH} caracteres.`, 'details');
    if (body.reason === 'other' && details.length < MODERATION_REASON_MIN_LENGTH) {
        throw badRequest('Contanos qué pasa para que podamos revisarlo.', 'details');
    }
    if (await reportModel.hasPending(listing.id, userId)) throw conflict('Ya denunciaste esta publicación. La estamos revisando.');

    const ID = await reportModel.create({ listingId: listing.id, reporterId: userId, reason: body.reason, details });
    res.status(201).json({ success: true, message: 'Gracias por avisar. Lo vamos a revisar.', result: await reportModel.find(ID) });
}

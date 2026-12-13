const cardModel = require('../models/cardModel');
const claimModel = require('../models/claimModel');
const conversationModel = require('../models/conversationModel');
const listingModel = require('../models/listingModel');
const userModel = require('../models/userModel');
const { badRequest, conflict, forbidden, notFound } = require('../helpers/httpError');
const { withTransaction } = require('../helpers/transaction');

const OPENING_MESSAGES = {
    vender: (card) => `¡Hola! Acabo de reservar tu ${card.name}. ¿Cómo coordinamos el pago y la entrega?`,
    cambiar: (card) => `¡Hola! Me interesa tu ${card.name} para cambiar. ¿Vemos qué cartas te sirven?`,
    busco: (card) => `¡Hola! Tengo el ${card.name} que estás buscando. ¿Lo coordinamos?`
};

const lockActiveClaim = async (claimId, db) => {
    const found = await claimModel.find(claimId, db);
    if (!found) throw notFound('La reserva no existe.');
    const listing = await listingModel.find(found.listingId, db, true);
    const claim = await claimModel.find(claimId, db, true);
    return { claim, listing };
}

const respond = async (res, status, message, claimId, extra = {}) => {
    const claim = await claimModel.findDetailed(claimId);
    res.status(status).json({
        success: true,
        message,
        result: { claim, listing: await listingModel.findDetailed(claim.listingId), ...extra }
    });
}

exports.store = async (req, res) => {
    const userId = req.user.id;
    const { claimId, conversationId } = await withTransaction(async (db) => {
        const listing = await listingModel.find(req.params.ID, db, true);
        if (!listing) throw notFound('La publicación ya no existe.');
        const seller = await userModel.findAuthById(listing.userId);
        if (seller?.status !== 'activo') throw notFound('La publicación ya no existe.');
        if (listing.userId === userId) throw badRequest('No podés reservar tu propia publicación.');
        if (listing.status !== 'disponible' || await claimModel.findActiveForListing(listing.id, db)) {
            throw conflict('Alguien se te adelantó: esta carta ya fue reservada.');
        }

        const card = await cardModel.find(listing.cardId);
        const claimId = await claimModel.create({ listingId: listing.id, claimantId: userId }, db);
        await listingModel.setStatus(listing.id, 'reservado', db);
        const { ID: conversationId } = await conversationModel.getOrCreate({ userId, peerId: listing.userId, listingId: listing.id, claimId }, db);
        await conversationModel.addMessage({ conversationId, senderId: userId, body: OPENING_MESSAGES[listing.intent](card) }, db);
        return { claimId, conversationId };
    });

    await respond(res, 201, 'Reserva creada', claimId, { conversationId });
}

exports.cancel = async (req, res) => {
    const userId = req.user.id;
    const claimId = await withTransaction(async (db) => {
        const { claim, listing } = await lockActiveClaim(req.params.ID, db);
        if (claim.claimantId !== userId && listing?.userId !== userId) throw forbidden('No podés cancelar esta reserva.');
        if (claim.status !== 'active') throw conflict('Esta reserva ya no está activa.');

        await claimModel.close(claim.id, { status: 'cancelled', cancelledBy: userId }, db);
        if (listing?.status === 'reservado') await listingModel.setStatus(listing.id, 'disponible', db);
        return claim.id;
    });

    await respond(res, 200, 'Reserva cancelada', claimId);
}

exports.complete = async (req, res) => {
    const userId = req.user.id;
    const claimId = await withTransaction(async (db) => {
        const { claim, listing } = await lockActiveClaim(req.params.ID, db);
        if (listing?.userId !== userId) throw forbidden('Solo quien publicó puede marcar la transacción como completada.');
        if (claim.status !== 'active') throw conflict('Esta reserva ya no está activa.');

        await claimModel.close(claim.id, { status: 'completed' }, db);
        await listingModel.setStatus(listing.id, 'completado', db);
        return claim.id;
    });

    await respond(res, 200, 'Transacción completada', claimId);
}

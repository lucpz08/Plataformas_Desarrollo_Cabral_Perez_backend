const claimModel = require('../models/claimModel');
const conversationModel = require('../models/conversationModel');
const listingModel = require('../models/listingModel');
const userModel = require('../models/userModel');
const { MESSAGE_MAX_LENGTH } = require('../helpers/constants');
const { badRequest, conflict, forbidden, notFound } = require('../helpers/httpError');
const { withTransaction } = require('../helpers/transaction');
const { text } = require('../helpers/validation');

const withListings = async (conversations) => {
    const ids = [...new Set(conversations.map((conversation) => conversation.listingId).filter(Boolean))];
    const listings = await listingModel.findDetailedByIds(ids);
    return conversations.map((conversation) => ({
        ...conversation,
        listing: listings.find((listing) => listing.id === conversation.listingId) ?? null
    }));
}

const findDetail = async (ID, userId) => {
    const conversation = await conversationModel.findOneForUser(ID, userId);
    if (!conversation) return null;
    const [withListing] = await withListings([conversation]);
    return { ...withListing, messages: await conversationModel.getMessages(conversation.id) };
}

const findParticipatingOrFail = async (ID, userId) => {
    const conversation = await conversationModel.find(ID);
    if (!conversation || !conversation.participants.includes(userId)) {
        throw notFound('No encontramos esta conversación.');
    }
    return conversation;
}

exports.index = async (req, res) => {
    const conversations = await conversationModel.findForUser(req.user.id);
    res.json({ success: true, results: await withListings(conversations) });
}

exports.unreadCount = async (req, res) => {
    res.json({ success: true, result: { total: await conversationModel.countUnread(req.user.id) } });
}

exports.contacts = async (req, res) => {
    const results = await conversationModel.findContacts(req.user.id, req.query.query ?? '');
    res.json({ success: true, results });
}

exports.show = async (req, res) => {
    const conversation = await findDetail(req.params.ID, req.user.id);
    if (!conversation) throw notFound('No encontramos esta conversación.');
    res.json({ success: true, result: conversation });
}

exports.store = async (req, res) => {
    const userId = req.user.id;
    const body = req.body ?? {};
    const peerId = Number(body.peerId);
    const listingId = body.listingId ? Number(body.listingId) : null;

    if (peerId === userId) throw badRequest('No podés iniciar un chat con vos mismo.', 'peerId');
    const peer = Number.isInteger(peerId) ? await userModel.findAuthById(peerId) : null;
    if (!peer) throw notFound('Ese usuario no existe.');

    let claimId = null;
    if (listingId !== null) {
        const listing = await listingModel.find(listingId);
        if (!listing) throw notFound('La publicación ya no existe.');
        if (![userId, peerId].includes(listing.userId)) {
            throw badRequest('Esa publicación no es de ninguno de los dos.', 'listingId');
        }
        const activeClaim = await claimModel.findActiveForListing(listingId);
        if (activeClaim && [userId, peerId].includes(activeClaim.claimantId)) claimId = activeClaim.id;
    }

    const { ID, created } = await withTransaction(async (db) => {
        const existing = await conversationModel.findBetween({ userId, peerId, listingId }, db);
        if (!existing && peer.status !== 'activo') throw conflict('Esa cuenta no está disponible para chatear.');
        return conversationModel.getOrCreate({ userId, peerId, listingId, claimId }, db);
    });

    res.status(created ? 201 : 200).json({
        success: true,
        message: created ? 'Chat creado' : 'Chat existente',
        result: await findDetail(ID, userId)
    });
}

exports.markAsRead = async (req, res) => {
    const conversation = await findParticipatingOrFail(req.params.ID, req.user.id);
    const updated = await conversationModel.markAsRead(conversation.id, req.user.id);
    res.json({ success: true, result: { updated } });
}

exports.send = async (req, res) => {
    const userId = req.user.id;
    const body = text(req.body?.body);
    if (!body) throw badRequest('El mensaje no puede estar vacío.', 'body');
    if (body.length > MESSAGE_MAX_LENGTH) throw badRequest(`El mensaje admite hasta ${MESSAGE_MAX_LENGTH} caracteres.`, 'body');

    const conversation = await findParticipatingOrFail(req.params.ID, userId);
    const peer = await userModel.findAuthById(conversation.participants.find((id) => id !== userId));
    if (peer?.status !== 'activo') throw forbidden('No podés escribirle a una cuenta suspendida.');

    const messageId = await withTransaction((db) => conversationModel.addMessage({ conversationId: conversation.id, senderId: userId, body }, db));
    res.status(201).json({ success: true, message: 'Mensaje enviado', result: await conversationModel.findMessage(messageId) });
}

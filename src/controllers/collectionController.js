const cardModel = require('../models/cardModel');
const collectionModel = require('../models/collectionModel');
const { COLLECTION_MAX_QUANTITY, COLLECTION_NOTES_MAX_LENGTH, CONDITIONS, LANGUAGES } = require('../helpers/constants');
const { badRequest, conflict, notFound } = require('../helpers/httpError');
const { text } = require('../helpers/validation');

const findOwnedOrFail = async (ID, userId) => {
    const item = await collectionModel.find(ID);
    if (!item || item.userId !== userId) throw notFound('La carta no está en tu álbum');
    return item;
}

exports.index = async (req, res) => {
    const results = await collectionModel.findByUser(req.user.id);
    res.json({ success: true, results });
}

exports.stats = async (req, res) => {
    const result = await collectionModel.getStats(req.user.id);
    res.json({ success: true, result });
}

exports.store = async (req, res) => {
    const body = req.body ?? {};
    const quantity = Number(body.quantity ?? 1);
    const notes = text(body.notes);

    if (!CONDITIONS.includes(body.condition)) throw badRequest('Elegí el estado de la carta.', 'condition');
    if (!LANGUAGES.includes(body.language)) throw badRequest('Elegí el idioma de la carta.', 'language');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > COLLECTION_MAX_QUANTITY) {
        throw badRequest(`La cantidad tiene que ser entre 1 y ${COLLECTION_MAX_QUANTITY}.`, 'quantity');
    }
    if (notes.length > COLLECTION_NOTES_MAX_LENGTH) {
        throw badRequest(`Las notas admiten hasta ${COLLECTION_NOTES_MAX_LENGTH} caracteres.`, 'notes');
    }

    const card = await cardModel.find(body.cardId);
    if (!card || !card.active) throw badRequest('Esa carta no está disponible en el catálogo.', 'cardId');

    const { ID, merged } = await collectionModel.addCard({
        userId: req.user.id,
        cardId: card.id,
        condition: body.condition,
        language: body.language,
        quantity,
        notes,
        requestVerification: body.requestVerification === true
    });
    const item = await collectionModel.find(ID);

    res.status(merged ? 200 : 201).json({
        success: true,
        message: merged ? `Ahora tenés ${item.quantity} ${card.name} en ese estado` : `${card.name} se agregó a tu álbum`,
        merged,
        result: item
    });
}

exports.requestVerification = async (req, res) => {
    const item = await findOwnedOrFail(req.params.ID, req.user.id);
    if (!['none', 'rejected'].includes(item.verification)) {
        throw conflict(item.verification === 'pending' ? 'La verificación ya está en revisión.' : 'La carta ya está verificada.');
    }
    await collectionModel.requestVerification(item.id);
    res.json({ success: true, message: 'Pediste la verificación de la carta', result: await collectionModel.find(item.id) });
}

exports.removeMany = async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(Number))] : [];
    if (ids.length === 0 || ids.some((ID) => !Number.isInteger(ID) || ID <= 0)) {
        throw badRequest('Indicá las cartas a eliminar en "ids".', 'ids');
    }
    const result = await collectionModel.removeMany(req.user.id, ids);
    res.json({ success: true, ...result });
}

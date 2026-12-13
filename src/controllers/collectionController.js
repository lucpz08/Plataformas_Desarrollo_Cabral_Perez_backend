const cardModel = require('../models/cardModel');
const collectionModel = require('../models/collectionModel');
const { COLLECTION_MAX_QUANTITY, COLLECTION_NOTES_MAX_LENGTH, CONDITION_LABELS, CONDITION_VALUE_FACTORS, CONDITIONS, LANGUAGES, VERIFIED_VALUE_BONUS } = require('../helpers/constants');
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

const valueItem = (item, market) => {
    const reference = item.card.referencePrice ?? 0;
    const factor = (CONDITION_VALUE_FACTORS[item.condition] ?? 1) + (item.verification === 'verified' ? VERIFIED_VALUE_BONUS : 0);
    const unitValue = Math.round((reference * factor) / 100) * 100;
    return {
        ...item,
        factor,
        unitValue,
        totalValue: unitValue * item.quantity,
        referenceTotal: reference * item.quantity,
        lowestPrice: market.lowestPrice
    };
}

const sumBy = (items, key) => items.reduce((sum, item) => sum + item[key], 0);

exports.valuation = async (req, res) => {
    const owned = (await collectionModel.findByUser(req.user.id)).filter((item) => item.card);
    const markets = await Promise.all(owned.map((item) => cardModel.getMarketSummary(item.cardId)));
    const items = owned.map((item, index) => valueItem(item, markets[index]));

    const total = sumBy(items, 'totalValue');
    const referenceTotal = sumBy(items, 'referenceTotal');
    const verifiedValue = sumBy(items.filter((item) => item.verification === 'verified'), 'totalValue');

    const bySet = new Map();
    items.forEach((item) => {
        const current = bySet.get(item.card.setId) ?? { label: item.card.setName, value: 0, cards: 0 };
        bySet.set(item.card.setId, { ...current, value: current.value + item.totalValue, cards: current.cards + item.quantity });
    });

    res.json({
        success: true,
        result: {
            total,
            referenceTotal,
            conditionAdjustment: total - referenceTotal,
            verifiedShare: total ? verifiedValue / total : 0,
            cards: sumBy(items, 'quantity'),
            top: [...items].sort((a, b) => b.unitValue - a.unitValue).slice(0, 5),
            bySet: [...bySet.values()].sort((a, b) => b.value - a.value),
            byCondition: CONDITIONS.map((condition) => {
                const matching = items.filter((item) => item.condition === condition);
                return { label: CONDITION_LABELS[condition], value: sumBy(matching, 'totalValue'), cards: sumBy(matching, 'quantity') };
            }).filter((row) => row.cards > 0),
            items: [...items].sort((a, b) => b.totalValue - a.totalValue)
        }
    });
}

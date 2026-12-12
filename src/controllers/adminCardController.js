const cardModel = require('../models/cardModel');
const { CARD_RARITIES, CARD_TYPES, MAX_REFERENCE_PRICE } = require('../helpers/constants');
const { badRequest, conflict, notFound } = require('../helpers/httpError');
const { text } = require('../helpers/validation');

const SET_ID_PATTERN = /^[a-z0-9]{2,12}$/;
const NUMBER_PATTERN = /^[0-9]{1,4}[a-z]?$/i;

const isValidUrl = (value) => {
    try {
        return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch (error) {
        return false;
    }
}

const readEditableFields = (body) => {
    const name = text(body.name);
    const referencePrice = Number(body.referencePrice);
    const imageSmall = text(body.imageSmall) || null;
    const imageLarge = text(body.imageLarge) || null;

    if (name.length < 2) throw badRequest('Ingresá el nombre de la carta.', 'name');
    if (!CARD_TYPES.includes(body.type)) throw badRequest('Elegí un tipo.', 'type');
    if (!CARD_RARITIES.includes(body.rarity)) throw badRequest('Elegí una rareza.', 'rarity');
    if (!Number.isInteger(referencePrice) || referencePrice <= 0 || referencePrice > MAX_REFERENCE_PRICE) {
        throw badRequest('Ingresá un precio entero mayor a 0.', 'referencePrice');
    }
    if (imageSmall && !isValidUrl(imageSmall)) throw badRequest('URL inválida.', 'imageSmall');
    if (imageLarge && !isValidUrl(imageLarge)) throw badRequest('URL inválida.', 'imageLarge');

    return { name, type: body.type, rarity: body.rarity, referencePrice, imageSmall, imageLarge, active: body.active !== false };
}

const findOrFail = async (ID) => {
    const card = await cardModel.findWithUsage(ID);
    if (!card) throw notFound('La carta no existe o ha dejado de existir');
    return card;
}

exports.adjustedPrice = (price, percent) => Math.max(1000, Math.round((price * (1 + percent / 100)) / 1000) * 1000);

exports.index = async (req, res) => {
    const { query, setId, type, status, sort } = req.query;
    const results = await cardModel.listWithUsage({ query, setId, type, status, sort });
    res.json({ success: true, results });
}

exports.stats = async (req, res) => {
    const result = await cardModel.getStats();
    res.json({ success: true, result });
}

exports.store = async (req, res) => {
    const body = req.body ?? {};
    const setId = text(body.setId).toLowerCase();
    const number = text(body.number);
    const setName = text(body.setName);
    const setTotal = Number(body.setTotal);

    if (!SET_ID_PATTERN.test(setId)) throw badRequest('Usá de 2 a 12 letras minúsculas o números (ej: base1, sv3pt5).', 'setId');
    if (setName.length < 2) throw badRequest('Ingresá el nombre de la expansión.', 'setName');
    if (!Number.isInteger(setTotal) || setTotal < 1 || setTotal > 999) throw badRequest('Entre 1 y 999.', 'setTotal');
    if (!NUMBER_PATTERN.test(number)) throw badRequest('Número inválido (ej: 4, 215, 25a).', 'number');

    const fields = readEditableFields(body);
    const existingSet = await cardModel.findSet(setId);
    if (existingSet && existingSet.name !== setName) {
        throw badRequest(`La expansión ${setId} ya existe como "${existingSet.name}".`, 'setName');
    }
    const ID = `${setId}-${number}`;
    if (await cardModel.find(ID)) throw conflict('Ya existe una carta con ese número en esa expansión.', 'number');

    await cardModel.create({ id: ID, setId, setName, setTotal, number, ...fields });
    res.status(201).json({ success: true, message: 'La carta se agregó al catálogo', result: await cardModel.findWithUsage(ID) });
}

exports.update = async (req, res) => {
    const card = await findOrFail(req.params.ID);
    const fields = readEditableFields(req.body ?? {});
    await cardModel.update(card.id, fields);
    res.json({ success: true, message: 'La carta se modificó correctamente', result: await cardModel.findWithUsage(card.id) });
}

exports.setActive = async (req, res) => {
    const card = await findOrFail(req.params.ID);
    if (typeof req.body?.active !== 'boolean') throw badRequest('Indicá si la carta queda visible (true o false).', 'active');
    await cardModel.setActive(card.id, req.body.active);
    res.json({
        success: true,
        message: req.body.active ? 'La carta vuelve a estar visible' : 'La carta quedó oculta',
        result: await cardModel.findWithUsage(card.id)
    });
}

exports.destroy = async (req, res) => {
    const card = await findOrFail(req.params.ID);
    if (card.usage.references > 0) {
        throw conflict('Está en álbumes o publicaciones. Desactivala para que no se pueda agregar más.');
    }
    await cardModel.remove(card.id);
    res.json({ success: true, message: 'La carta se eliminó del catálogo' });
}

exports.adjustPrices = async (req, res) => {
    const setId = text(req.body?.setId);
    const percent = Number(req.body?.percent);
    if (!Number.isFinite(percent) || percent === 0 || percent < -90 || percent > 500) {
        throw badRequest('Ingresá un porcentaje entre -90 y 500 (distinto de 0).', 'percent');
    }
    const updated = await cardModel.adjustPrices(setId, (price) => exports.adjustedPrice(price, percent));
    if (updated === 0) throw badRequest('No hay cartas en esa expansión.', 'setId');
    res.json({ success: true, message: `Se actualizaron ${updated} precios`, updated });
}

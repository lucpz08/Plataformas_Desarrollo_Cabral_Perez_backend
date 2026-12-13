const cardModel = require('../models/cardModel');
const claimModel = require('../models/claimModel');
const listingModel = require('../models/listingModel');
const reportModel = require('../models/reportModel');
const { CONDITIONS, INTENTS, LISTING_BULK_MAX, LISTING_MAX_DESCRIPTION, LISTING_MAX_PRICE, PROVINCES, ROLES } = require('../helpers/constants');
const { badRequest, conflict, forbidden, notFound } = require('../helpers/httpError');
const { text } = require('../helpers/validation');

const SORT_OPTIONS = ['recent', 'price_asc', 'price_desc'];
const RELATED_LIMIT = 4;

const toQueryNumber = (value) => {
    if (value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
}

const normalizeShared = ({ description, province }) => {
    const descriptionText = text(description);
    if (descriptionText.length > LISTING_MAX_DESCRIPTION) {
        throw badRequest(`La descripción admite hasta ${LISTING_MAX_DESCRIPTION} caracteres.`, 'description');
    }
    if (province && !PROVINCES.includes(province)) throw badRequest('Elegí una provincia válida.', 'province');
    return { description: descriptionText, province: province || null };
}

const normalizeFields = ({ intent, price, description, province }) => ({
    intent,
    price: normalizePrice(intent, price),
    ...normalizeShared({ description, province })
});

const normalizePrice = (intent, price) => {
    const value = intent === 'cambiar' || price === '' || price === null || price === undefined ? null : Number(price);
    if (value !== null && (!Number.isInteger(value) || value <= 0 || value > LISTING_MAX_PRICE)) {
        throw badRequest('Ingresá un precio válido.', 'price');
    }
    if (intent === 'vender' && value === null) throw badRequest('Las cartas en venta necesitan un precio.', 'price');
    return value;
}

const claimForViewer = (claim, listing, viewer) => {
    if (!claim) return null;
    const involved = viewer && (viewer.id === listing.userId || viewer.id === claim.claimantId || viewer.role === ROLES.ADMIN);
    if (involved) return claim;
    return { status: claim.status, createdAt: claim.createdAt, closedAt: claim.closedAt };
}

const findOwnedOrFail = async (ID, userId) => {
    const listing = await listingModel.find(ID);
    if (!listing) throw notFound('La publicación ya no existe.');
    if (listing.userId !== userId) throw forbidden('Solo podés modificar tus publicaciones.');
    return listing;
}

exports.index = async (req, res) => {
    const { query = '', intent = '', province = '', condition = '', minPrice, maxPrice, verified, sort } = req.query;
    if (intent && !INTENTS.includes(intent)) throw badRequest('Tipo de publicación inválido.', 'intent');
    if (condition && !CONDITIONS.includes(condition)) throw badRequest('Estado inválido.', 'condition');

    const results = await listingModel.search({
        query,
        intent,
        province,
        condition,
        minPrice: toQueryNumber(minPrice),
        maxPrice: toQueryNumber(maxPrice),
        verifiedOnly: verified === '1' || verified === 'true',
        sort: SORT_OPTIONS.includes(sort) ? sort : 'recent'
    });
    res.json({ success: true, results });
}

exports.summary = async (req, res) => {
    const result = await listingModel.getSummary();
    res.json({ success: true, result });
}

exports.show = async (req, res) => {
    const listing = await listingModel.findDetailed(req.params.ID);
    const viewer = req.user;
    const canSee = listing && (listing.seller.status === 'activo' || listing.userId === viewer?.id || viewer?.role === ROLES.ADMIN);
    if (!canSee) throw notFound('Publicación no encontrada');

    const [sameCard, sameSeller, sellerActiveListings, market, activeClaim, lastClaim, reportedByMe] = await Promise.all([
        listingModel.search({ cardId: listing.cardId, limit: RELATED_LIMIT + 1 }),
        listingModel.search({ userId: listing.userId, limit: RELATED_LIMIT + 1 }),
        listingModel.countActiveBySeller(listing.userId),
        cardModel.getMarketSummary(listing.cardId),
        claimModel.findActiveForListing(listing.id),
        claimModel.findLastForListing(listing.id),
        viewer ? reportModel.hasPending(listing.id, viewer.id) : false
    ]);
    const others = (list) => list.filter((other) => other.id !== listing.id).slice(0, RELATED_LIMIT);

    res.json({
        success: true,
        result: {
            ...listing,
            seller: { ...listing.seller, activeListings: sellerActiveListings },
            market,
            activeClaim: claimForViewer(activeClaim, listing, viewer),
            lastClaim: claimForViewer(lastClaim, listing, viewer),
            reportedByMe,
            related: { sameCard: others(sameCard), sameSeller: others(sameSeller) }
        }
    });
}

exports.myWanted = async (req, res) => {
    const results = await listingModel.findOpenWantedCardIds(req.user.id);
    res.json({ success: true, results });
}

exports.publishFromCollection = async (req, res) => {
    const body = req.body ?? {};
    if (!['vender', 'cambiar'].includes(body.intent)) {
        throw badRequest('Desde el álbum solo podés vender o cambiar cartas.', 'intent');
    }
    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) throw badRequest('Elegí al menos una carta para publicar.', 'entries');
    if (entries.length > LISTING_BULK_MAX) throw badRequest(`Podés publicar hasta ${LISTING_BULK_MAX} cartas a la vez.`, 'entries');

    const fields = { intent: body.intent, ...normalizeShared({ description: body.description, province: body.province }) };
    const normalized = entries.map((entry) => ({
        collectionItemId: Number(entry?.collectionItemId),
        price: normalizePrice(body.intent, entry?.price)
    }));
    if (new Set(normalized.map((entry) => entry.collectionItemId)).size !== normalized.length) {
        throw badRequest('Hay cartas repetidas en la publicación.', 'entries');
    }

    const ids = await listingModel.publishFromCollection({
        userId: req.user.id,
        entries: normalized,
        fields,
        validateItem: (item) => {
            if (!item || item.user_id !== req.user.id) throw forbidden('Solo podés publicar cartas de tu álbum.');
            if (item.has_open_listing) throw conflict('Una de las cartas ya tiene una publicación activa.');
        }
    });

    res.status(201).json({
        success: true,
        message: ids.length > 1 ? `Publicaste ${ids.length} cartas` : 'Carta publicada',
        results: await listingModel.findDetailedByIds(ids)
    });
}

exports.createWanted = async (req, res) => {
    const body = req.body ?? {};
    const card = await cardModel.find(body.cardId);
    if (!card || !card.active) throw badRequest('Esa carta no está disponible en el catálogo.', 'cardId');

    const wanted = await listingModel.findOpenWantedCardIds(req.user.id);
    if (wanted.includes(card.id)) throw conflict('Ya tenés una publicación activa buscando esta carta.', 'cardId');

    const fields = normalizeFields({ intent: 'busco', price: body.price, description: body.description, province: body.province });
    const ID = await listingModel.createWanted({ userId: req.user.id, cardId: card.id, ...fields });

    res.status(201).json({ success: true, message: 'Publicaste que buscás esta carta', result: await listingModel.findDetailed(ID) });
}

exports.update = async (req, res) => {
    const listing = await findOwnedOrFail(req.params.ID, req.user.id);
    if (listing.status !== 'disponible') throw conflict('Solo se pueden editar publicaciones disponibles.');

    const body = req.body ?? {};
    const allowed = listing.collectionItemId ? ['vender', 'cambiar'] : ['busco'];
    if (!allowed.includes(body.intent)) throw badRequest('Ese tipo de publicación no aplica a esta carta.', 'intent');

    await listingModel.update(listing.id, normalizeFields(body));
    res.json({ success: true, message: 'Publicación actualizada', result: await listingModel.findDetailed(listing.id) });
}

exports.close = async (req, res) => {
    const listing = await findOwnedOrFail(req.params.ID, req.user.id);
    if (listing.status !== 'disponible') throw conflict('Solo se pueden dar de baja publicaciones disponibles.');

    await listingModel.setStatus(listing.id, 'cancelado');
    res.json({ success: true, message: 'Publicación dada de baja', result: await listingModel.findDetailed(listing.id) });
}

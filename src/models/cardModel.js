const connection = require('../../db');
const { mapRow } = require('../helpers/caseHelper');

const SORTS = {
    set: 'c.set_name ASC, CAST(c.number AS UNSIGNED) ASC, c.number ASC',
    name: 'c.name ASC',
    price_desc: 'c.reference_price DESC',
    usage: 'usage_owners DESC, usage_listings DESC, c.name ASC'
};

const USAGE_COLUMNS = `
    (SELECT COUNT(DISTINCT ci.user_id) FROM collection_items ci WHERE ci.card_id = c.id) AS usage_owners,
    (SELECT COALESCE(SUM(ci.quantity), 0) FROM collection_items ci WHERE ci.card_id = c.id) AS usage_copies,
    (SELECT COUNT(*) FROM listings l WHERE l.card_id = c.id AND l.status IN ('disponible', 'reservado')) AS usage_listings,
    (SELECT COUNT(*) FROM collection_items ci WHERE ci.card_id = c.id)
        + (SELECT COUNT(*) FROM listings l WHERE l.card_id = c.id) AS usage_references
`;

exports.toCard = (row) => {
    if (!row) return null;
    const { usageOwners, usageCopies, usageListings, usageReferences, ...card } = mapRow(row);
    const result = { ...card, active: Boolean(card.active) };
    if (usageOwners !== undefined) {
        result.usage = {
            owners: Number(usageOwners),
            copies: Number(usageCopies),
            listings: Number(usageListings),
            references: Number(usageReferences)
        };
    }
    return result;
}

const buildFilters = ({ query = '', setId = '', type = '', status = '' }) => {
    const conditions = [];
    const params = [];
    const text = String(query).trim().toLowerCase();
    if (text) {
        conditions.push('(LOWER(c.name) LIKE ? OR LOWER(c.set_name) LIKE ?)');
        params.push(`%${text}%`, `%${text}%`);
    }
    if (setId) {
        conditions.push('c.set_id = ?');
        params.push(setId);
    }
    if (type) {
        conditions.push('c.type = ?');
        params.push(type);
    }
    if (status === 'active') conditions.push('c.active = 1');
    if (status === 'inactive') conditions.push('c.active = 0');
    return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
}

exports.search = async (filters) => {
    const { where, params } = buildFilters({ ...filters, status: 'active' });
    const [results] = await connection.query(`SELECT c.* FROM cards c ${where} ORDER BY ${SORTS.set}`, params);
    return results.map(exports.toCard);
}

exports.listWithUsage = async ({ sort = 'set', ...filters }) => {
    const { where, params } = buildFilters(filters);
    const query = `
        SELECT c.*, ${USAGE_COLUMNS}
        FROM cards c
        ${where}
        ORDER BY ${SORTS[sort] ?? SORTS.set}
    `;
    const [results] = await connection.query(query, params);
    return results.map(exports.toCard);
}

exports.find = async (ID) => {
    const [results] = await connection.query('SELECT c.* FROM cards c WHERE c.id = ?', [ID]);
    return exports.toCard(results[0]);
}

exports.findWithUsage = async (ID) => {
    const [results] = await connection.query(`SELECT c.*, ${USAGE_COLUMNS} FROM cards c WHERE c.id = ?`, [ID]);
    return exports.toCard(results[0]);
}

exports.getSets = async () => {
    const query = `
        SELECT set_id AS id, MIN(set_name) AS name, MAX(set_total) AS total
        FROM cards
        GROUP BY set_id
        ORDER BY MIN(set_name)
    `;
    const [results] = await connection.query(query);
    return results;
}

exports.getMarketSummary = async (ID) => {
    const query = `
        SELECT
            SUM(l.intent = 'vender' AND l.price IS NOT NULL) AS for_sale,
            SUM(l.intent = 'cambiar') AS for_trade,
            SUM(l.intent = 'busco') AS wanted,
            MIN(CASE WHEN l.intent = 'vender' THEN l.price END) AS lowest_price
        FROM listings l
        INNER JOIN users u ON u.id = l.user_id AND u.status = 'activo'
        WHERE l.card_id = ? AND l.status = 'disponible'
    `;
    const [[row]] = await connection.query(query, [ID]);
    return {
        forSale: Number(row.for_sale ?? 0),
        forTrade: Number(row.for_trade ?? 0),
        wanted: Number(row.wanted ?? 0),
        lowestPrice: row.lowest_price === null ? null : Number(row.lowest_price)
    };
}

const EMPTY_MARKET = { forSale: 0, forTrade: 0, wanted: 0, lowestPrice: null };

exports.getMarketSummaries = async (cardIds) => {
    if (cardIds.length === 0) return {};
    const [rows] = await connection.query(`
        SELECT
            l.card_id,
            SUM(l.intent = 'vender' AND l.price IS NOT NULL) AS for_sale,
            SUM(l.intent = 'cambiar') AS for_trade,
            SUM(l.intent = 'busco') AS wanted,
            MIN(CASE WHEN l.intent = 'vender' THEN l.price END) AS lowest_price
        FROM listings l
        INNER JOIN users u ON u.id = l.user_id AND u.status = 'activo'
        WHERE l.card_id IN (?) AND l.status = 'disponible'
        GROUP BY l.card_id
    `, [cardIds]);
    const summaries = Object.fromEntries(cardIds.map((ID) => [ID, { ...EMPTY_MARKET }]));
    rows.forEach((row) => {
        summaries[row.card_id] = {
            forSale: Number(row.for_sale ?? 0),
            forTrade: Number(row.for_trade ?? 0),
            wanted: Number(row.wanted ?? 0),
            lowestPrice: row.lowest_price === null ? null : Number(row.lowest_price)
        };
    });
    return summaries;
}

exports.getStats = async () => {
    const query = `
        SELECT
            COUNT(*) AS total,
            SUM(active = 1) AS active,
            SUM(active = 0) AS inactive,
            COUNT(DISTINCT set_id) AS sets,
            (SELECT COUNT(DISTINCT card_id) FROM collection_items) AS in_albums,
            COALESCE(SUM(CASE WHEN active = 1 THEN reference_price END), 0) AS catalog_value
        FROM cards
    `;
    const [[row]] = await connection.query(query);
    return Object.fromEntries(Object.entries(mapRow(row)).map(([key, value]) => [key, Number(value ?? 0)]));
}

exports.findSet = async (setId) => {
    const [results] = await connection.query('SELECT set_id AS id, set_name AS name, set_total AS total FROM cards WHERE set_id = ? LIMIT 1', [setId]);
    return results[0] ?? null;
}

exports.create = async (card) => {
    const query = `
        INSERT INTO cards (id, name, set_id, set_name, set_total, number, type, rarity, reference_price, image_small, image_large, active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await connection.query(query, [
        card.id, card.name, card.setId, card.setName, card.setTotal, card.number, card.type, card.rarity,
        card.referencePrice, card.imageSmall, card.imageLarge, card.active ? 1 : 0
    ]);
}

exports.update = async (ID, card) => {
    const query = `
        UPDATE cards
        SET name = ?, type = ?, rarity = ?, reference_price = ?, image_small = ?, image_large = ?, active = ?
        WHERE id = ?
    `;
    await connection.query(query, [
        card.name, card.type, card.rarity, card.referencePrice, card.imageSmall, card.imageLarge, card.active ? 1 : 0, ID
    ]);
}

exports.setActive = async (ID, active) => {
    await connection.query('UPDATE cards SET active = ? WHERE id = ?', [active ? 1 : 0, ID]);
}

exports.remove = async (ID) => {
    await connection.query('DELETE FROM cards WHERE id = ?', [ID]);
}

exports.adjustPrices = async (setId, computePrice) => {
    const db = await connection.getConnection();
    try {
        await db.beginTransaction();
        const [cards] = await db.query(
            'SELECT id, reference_price FROM cards WHERE (? = \'\' OR set_id = ?) FOR UPDATE',
            [setId, setId]
        );
        for (const card of cards) {
            await db.query('UPDATE cards SET reference_price = ? WHERE id = ?', [computePrice(card.reference_price), card.id]);
        }
        await db.commit();
        return cards.length;
    } catch (error) {
        await db.rollback();
        throw error;
    } finally {
        db.release();
    }
}

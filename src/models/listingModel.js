const connection = require('../../db');
const cardModel = require('./cardModel');
const userModel = require('./userModel');
const { mapRow, splitRow } = require('../helpers/caseHelper');
const { cardColumns, itemColumns, profileColumns, ratingJoin } = require('./sqlFragments');

const SORTS = {
    recent: 'l.created_at DESC, l.id DESC',
    price_asc: 'l.price IS NULL, l.price ASC, l.created_at DESC',
    price_desc: 'l.price IS NULL, l.price DESC, l.created_at DESC'
};

const SELECT_DETAILED = `
    SELECT
        l.id, l.user_id, l.card_id, l.collection_item_id, l.intent, l.price, l.currency, l.description, l.status,
        l.province, l.moderation_reason, l.created_at, l.updated_at,
        ${cardColumns('c', 'card')},
        ${itemColumns('ci', 'item')},
        ${profileColumns('u', 'r', 'seller')}
    FROM listings l
    INNER JOIN cards c ON c.id = l.card_id
    INNER JOIN users u ON u.id = l.user_id
    LEFT JOIN collection_items ci ON ci.id = l.collection_item_id
    ${ratingJoin('u', 'r')}
`;

exports.toListing = (row) => {
    if (!row) return null;
    const { base, nested } = splitRow(row);
    const listing = mapRow(base);
    listing.card = cardModel.toCard(nested.card);
    listing.collectionItem = nested.item?.id ? mapRow(nested.item) : null;
    listing.seller = userModel.toProfile(nested.seller);
    return listing;
}

exports.search = async ({ query = '', intent = '', province = '', condition = '', minPrice = null, maxPrice = null, verifiedOnly = false, userId = null, cardId = null, sort = 'recent', limit = null }) => {
    const conditions = ["l.status = 'disponible'", "u.status = 'activo'"];
    const params = [];
    const text = String(query).trim().toLowerCase();

    if (text) {
        conditions.push('(LOWER(c.name) LIKE ? OR LOWER(c.set_name) LIKE ?)');
        params.push(`%${text}%`, `%${text}%`);
    }
    if (intent) {
        conditions.push('l.intent = ?');
        params.push(intent);
    }
    if (province) {
        conditions.push('l.province = ?');
        params.push(province);
    }
    if (condition) {
        conditions.push('ci.card_condition = ?');
        params.push(condition);
    }
    if (verifiedOnly) conditions.push("ci.verification = 'verified'");
    if (minPrice !== null || maxPrice !== null) conditions.push('l.price IS NOT NULL');
    if (minPrice !== null) {
        conditions.push('l.price >= ?');
        params.push(minPrice);
    }
    if (maxPrice !== null) {
        conditions.push('l.price <= ?');
        params.push(maxPrice);
    }
    if (userId !== null) {
        conditions.push('l.user_id = ?');
        params.push(userId);
    }
    if (cardId !== null) {
        conditions.push('l.card_id = ?');
        params.push(cardId);
    }

    const sql = `
        ${SELECT_DETAILED}
        WHERE ${conditions.join(' AND ')}
        ORDER BY ${SORTS[sort] ?? SORTS.recent}
        ${limit ? 'LIMIT ?' : ''}
    `;
    const [results] = await connection.query(sql, limit ? [...params, limit] : params);
    return results.map(exports.toListing);
}

exports.getSummary = async () => {
    const query = `
        SELECT COUNT(*) AS listings, COUNT(DISTINCT l.user_id) AS sellers, COUNT(DISTINCT l.province) AS provinces
        FROM listings l
        INNER JOIN users u ON u.id = l.user_id AND u.status = 'activo'
        WHERE l.status = 'disponible'
    `;
    const [[row]] = await connection.query(query);
    return { listings: Number(row.listings), sellers: Number(row.sellers), provinces: Number(row.provinces) };
}

exports.findDetailed = async (ID) => {
    const [results] = await connection.query(`${SELECT_DETAILED} WHERE l.id = ?`, [ID]);
    return exports.toListing(results[0]);
}

exports.findByUser = async (userId) => {
    const [results] = await connection.query(`${SELECT_DETAILED} WHERE l.user_id = ? ORDER BY l.created_at DESC, l.id DESC`, [userId]);
    return results.map(exports.toListing);
}

exports.findDetailedByIds = async (ids) => {
    if (ids.length === 0) return [];
    const [results] = await connection.query(`${SELECT_DETAILED} WHERE l.id IN (?) ORDER BY l.id`, [ids]);
    return results.map(exports.toListing);
}

exports.find = async (ID, db = connection, lock = false) => {
    const [results] = await db.query(`SELECT * FROM listings WHERE id = ? ${lock ? 'FOR UPDATE' : ''}`, [ID]);
    return mapRow(results[0]);
}

exports.countActiveBySeller = async (userId) => {
    const [[row]] = await connection.query(
        "SELECT COUNT(*) AS total FROM listings WHERE user_id = ? AND status = 'disponible'",
        [userId]
    );
    return Number(row.total);
}

exports.findOpenWantedCardIds = async (userId) => {
    const [results] = await connection.query(
        "SELECT card_id FROM listings WHERE user_id = ? AND intent = 'busco' AND status IN ('disponible', 'reservado')",
        [userId]
    );
    return results.map((row) => row.card_id);
}

exports.publishFromCollection = async ({ userId, entries, fields, validateItem }) => {
    const db = await connection.getConnection();
    try {
        await db.beginTransaction();
        const ids = entries.map((entry) => entry.collectionItemId);
        const [items] = await db.query(`
            SELECT ci.id, ci.user_id, ci.card_id, EXISTS (
                SELECT 1 FROM listings ol WHERE ol.collection_item_id = ci.id AND ol.status IN ('disponible', 'reservado')
            ) AS has_open_listing
            FROM collection_items ci
            WHERE ci.id IN (?)
            FOR UPDATE
        `, [ids]);

        const prepared = entries.map((entry) => {
            const item = items.find((candidate) => candidate.id === entry.collectionItemId);
            validateItem(item);
            return { item, price: entry.price };
        });

        const created = [];
        for (const { item, price } of prepared) {
            const [result] = await db.query(`
                INSERT INTO listings (user_id, card_id, collection_item_id, intent, price, description, province)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [userId, item.card_id, item.id, fields.intent, price, fields.description, fields.province]);
            created.push(result.insertId);
        }
        await db.commit();
        return created;
    } catch (error) {
        await db.rollback();
        throw error;
    } finally {
        db.release();
    }
}

exports.createWanted = async ({ userId, cardId, price, description, province }) => {
    const [result] = await connection.query(`
        INSERT INTO listings (user_id, card_id, collection_item_id, intent, price, description, province)
        VALUES (?, ?, NULL, 'busco', ?, ?, ?)
    `, [userId, cardId, price, description, province]);
    return result.insertId;
}

exports.update = async (ID, { intent, price, description, province }) => {
    await connection.query(
        'UPDATE listings SET intent = ?, price = ?, description = ?, province = ? WHERE id = ?',
        [intent, price, description, province, ID]
    );
}

exports.setStatus = async (ID, status, db = connection) => {
    await db.query('UPDATE listings SET status = ? WHERE id = ?', [status, ID]);
}

exports.findOpenForModeration = async () => {
    const [results] = await connection.query(`${SELECT_DETAILED} WHERE l.status IN ('disponible', 'reservado') ORDER BY l.id`);
    return results.map(exports.toListing);
}

exports.takeDown = async (ID, { adminId, reason }, db = connection) => {
    await db.query(`
        UPDATE listings SET status = 'cancelado', moderated_at = UTC_TIMESTAMP(), moderated_by = ?, moderation_reason = ?
        WHERE id = ?
    `, [adminId, reason, ID]);
}

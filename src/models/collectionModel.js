const connection = require('../../db');
const cardModel = require('./cardModel');
const userModel = require('./userModel');
const { mapRow, splitRow } = require('../helpers/caseHelper');
const { cardColumns, profileColumns, ratingJoin } = require('./sqlFragments');

const ITEM_COLUMNS = `
    ci.id, ci.user_id, ci.card_id, ci.quantity, ci.card_condition AS \`condition\`, ci.language, ci.notes, ci.photo_url,
    ci.verification, ci.verification_requested_at, ci.verified_at, ci.verified_by, ci.verification_note,
    ci.created_at, ci.updated_at
`;

const CARD_COLUMNS = cardColumns('c', 'card');

const OPEN_LISTING_COLUMNS = `
    ol.id AS open__id, ol.intent AS open__intent, ol.status AS open__status, ol.price AS open__price
`;

const OPEN_LISTING_JOIN = `
    LEFT JOIN listings ol ON ol.collection_item_id = ci.id AND ol.status IN ('disponible', 'reservado')
`;

exports.toItem = (row) => {
    if (!row) return null;
    const { base, nested } = splitRow(row);
    const item = mapRow(base);
    if (nested.card) item.card = nested.card.id ? cardModel.toCard(nested.card) : null;
    if (nested.open) item.openListing = nested.open.id ? mapRow(nested.open) : null;
    return item;
}

exports.findByUser = async (userId) => {
    const query = `
        SELECT ${ITEM_COLUMNS}, ${CARD_COLUMNS}, ${OPEN_LISTING_COLUMNS}
        FROM collection_items ci
        INNER JOIN cards c ON c.id = ci.card_id
        ${OPEN_LISTING_JOIN}
        WHERE ci.user_id = ?
        ORDER BY ci.created_at ASC, ci.id ASC
    `;
    const [results] = await connection.query(query, [userId]);
    return results.map(exports.toItem);
}

exports.find = async (ID) => {
    const query = `
        SELECT ${ITEM_COLUMNS}, ${CARD_COLUMNS}, ${OPEN_LISTING_COLUMNS}
        FROM collection_items ci
        INNER JOIN cards c ON c.id = ci.card_id
        ${OPEN_LISTING_JOIN}
        WHERE ci.id = ?
    `;
    const [results] = await connection.query(query, [ID]);
    return exports.toItem(results[0]);
}

exports.getStats = async (userId) => {
    const query = `
        SELECT
            COUNT(*) AS unique_cards,
            COALESCE(SUM(ci.quantity), 0) AS total_cards,
            COALESCE(SUM(ci.verification = 'verified'), 0) AS verified,
            COALESCE(SUM(EXISTS (
                SELECT 1 FROM listings ol WHERE ol.collection_item_id = ci.id AND ol.status IN ('disponible', 'reservado')
            )), 0) AS published,
            COALESCE(SUM(c.reference_price * ci.quantity), 0) AS estimated_value
        FROM collection_items ci
        INNER JOIN cards c ON c.id = ci.card_id
        WHERE ci.user_id = ?
    `;
    const [[row]] = await connection.query(query, [userId]);
    return Object.fromEntries(Object.entries(mapRow(row)).map(([key, value]) => [key, Number(value)]));
}

exports.findDuplicate = async ({ userId, cardId, condition, language }, db = connection) => {
    const query = `
        SELECT id, quantity, notes, verification
        FROM collection_items
        WHERE user_id = ? AND card_id = ? AND card_condition = ? AND language = ?
        FOR UPDATE
    `;
    const [results] = await db.query(query, [userId, cardId, condition, language]);
    return results[0] ?? null;
}

exports.addCard = async ({ userId, cardId, condition, language, quantity, notes, requestVerification }) => {
    const db = await connection.getConnection();
    try {
        await db.beginTransaction();
        const duplicate = await exports.findDuplicate({ userId, cardId, condition, language }, db);
        let ID;

        if (duplicate) {
            const shouldVerify = requestVerification && ['none', 'rejected'].includes(duplicate.verification);
            await db.query(`
                UPDATE collection_items
                SET quantity = quantity + ?,
                    notes = ?,
                    verification = IF(?, 'pending', verification),
                    verification_requested_at = IF(?, UTC_TIMESTAMP(), verification_requested_at),
                    verification_note = IF(?, NULL, verification_note)
                WHERE id = ?
            `, [quantity, notes || duplicate.notes, shouldVerify, shouldVerify, shouldVerify, duplicate.id]);
            ID = duplicate.id;
        } else {
            const [result] = await db.query(`
                INSERT INTO collection_items (user_id, card_id, quantity, card_condition, language, notes, verification, verification_requested_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [userId, cardId, quantity, condition, language, notes, requestVerification ? 'pending' : 'none', requestVerification ? new Date() : null]);
            ID = result.insertId;
        }

        await db.commit();
        return { ID, merged: Boolean(duplicate) };
    } catch (error) {
        await db.rollback();
        throw error;
    } finally {
        db.release();
    }
}

exports.requestVerification = async (ID) => {
    await connection.query(`
        UPDATE collection_items
        SET verification = 'pending', verification_requested_at = UTC_TIMESTAMP(), verification_note = NULL
        WHERE id = ?
    `, [ID]);
}

exports.removeMany = async (userId, ids) => {
    const db = await connection.getConnection();
    try {
        await db.beginTransaction();
        const [owned] = await db.query(`
            SELECT ci.id, EXISTS (
                SELECT 1 FROM listings ol WHERE ol.collection_item_id = ci.id AND ol.status IN ('disponible', 'reservado')
            ) AS has_open_listing
            FROM collection_items ci
            WHERE ci.user_id = ? AND ci.id IN (?)
            FOR UPDATE
        `, [userId, ids]);

        const removable = owned.filter((item) => !item.has_open_listing).map((item) => item.id);
        const blocked = owned.length - removable.length;
        if (removable.length > 0) {
            await db.query('DELETE FROM collection_items WHERE id IN (?)', [removable]);
        }
        await db.commit();
        return { removed: removable.length, blocked, notFound: ids.length - owned.length };
    } catch (error) {
        await db.rollback();
        throw error;
    } finally {
        db.release();
    }
}

const SELECT_FOR_MODERATION = `
    SELECT ${ITEM_COLUMNS}, ${CARD_COLUMNS},
        ${profileColumns('u', 'r', 'owner')},
        ${profileColumns('vu', 'vr', 'reviewer')}
    FROM collection_items ci
    INNER JOIN cards c ON c.id = ci.card_id
    INNER JOIN users u ON u.id = ci.user_id
    ${ratingJoin('u', 'r')}
    LEFT JOIN users vu ON vu.id = ci.verified_by
    ${ratingJoin('vu', 'vr')}
`;

const toModerationItem = (row) => {
    const { nested } = splitRow(row);
    const item = exports.toItem(row);
    return {
        ...item,
        requestedAt: item.verificationRequestedAt ?? item.createdAt,
        owner: userModel.toProfile(nested.owner),
        reviewer: userModel.toProfile(nested.reviewer)
    };
}

exports.findPendingVerifications = async () => {
    const [results] = await connection.query(`
        ${SELECT_FOR_MODERATION}
        WHERE ci.verification = 'pending'
        ORDER BY COALESCE(ci.verification_requested_at, ci.created_at) ASC, ci.id ASC
    `);
    return results.map(toModerationItem);
}

exports.findResolvedVerifications = async (limit) => {
    const [results] = await connection.query(`
        ${SELECT_FOR_MODERATION}
        WHERE ci.verification IN ('verified', 'rejected') AND ci.verified_at IS NOT NULL
        ORDER BY ci.verified_at DESC, ci.id DESC
        LIMIT ?
    `, [limit]);
    return results.map(toModerationItem);
}

exports.countPendingVerifications = async () => {
    const [[row]] = await connection.query("SELECT COUNT(*) AS total FROM collection_items WHERE verification = 'pending'");
    return Number(row.total);
}

exports.findForUpdate = async (ID, db) => {
    const [results] = await db.query('SELECT id, user_id, verification FROM collection_items WHERE id = ? FOR UPDATE', [ID]);
    return mapRow(results[0]);
}

exports.resolveVerification = async (ID, { status, adminId, note }, db = connection) => {
    await db.query(`
        UPDATE collection_items
        SET verification = ?, verified_at = UTC_TIMESTAMP(), verified_by = ?, verification_note = ?
        WHERE id = ?
    `, [status, adminId, note, ID]);
}

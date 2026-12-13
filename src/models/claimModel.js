const connection = require('../../db');
const userModel = require('./userModel');
const { mapRow, mapRows, splitRow } = require('../helpers/caseHelper');
const { profileColumns, ratingJoin } = require('./sqlFragments');

const SELECT_DETAILED = `
    SELECT
        cl.id, cl.listing_id, cl.claimant_id, cl.status, cl.cancelled_by, cl.closed_at, cl.created_at, cl.updated_at,
        ${profileColumns('u', 'r', 'claimant')}
    FROM claims cl
    INNER JOIN users u ON u.id = cl.claimant_id
    ${ratingJoin('u', 'r')}
`;

exports.toClaim = (row) => {
    if (!row) return null;
    const { base, nested } = splitRow(row);
    return { ...mapRow(base), claimant: userModel.toProfile(nested.claimant) };
}

exports.find = async (ID, db = connection, lock = false) => {
    const [results] = await db.query(`SELECT * FROM claims WHERE id = ? ${lock ? 'FOR UPDATE' : ''}`, [ID]);
    return mapRow(results[0]);
}

exports.findDetailed = async (ID) => {
    const [results] = await connection.query(`${SELECT_DETAILED} WHERE cl.id = ?`, [ID]);
    return exports.toClaim(results[0]);
}

exports.findActiveForListing = async (listingId, db = connection) => {
    const [results] = await db.query(`${SELECT_DETAILED} WHERE cl.listing_id = ? AND cl.status = 'active'`, [listingId]);
    return exports.toClaim(results[0]);
}

exports.findLastForListing = async (listingId) => {
    const [results] = await connection.query(
        `${SELECT_DETAILED} WHERE cl.listing_id = ? ORDER BY cl.created_at DESC, cl.id DESC LIMIT 1`,
        [listingId]
    );
    return exports.toClaim(results[0]);
}

exports.findByClaimant = async (userId) => {
    const [results] = await connection.query(`
        SELECT cl.*, (
            SELECT cv.id FROM conversations cv
            WHERE cv.listing_id = cl.listing_id
            AND ((cv.user_one_id = cl.claimant_id AND cv.user_two_id = l.user_id) OR (cv.user_one_id = l.user_id AND cv.user_two_id = cl.claimant_id))
            ORDER BY cv.id
            LIMIT 1
        ) AS conversation_id
        FROM claims cl
        INNER JOIN listings l ON l.id = cl.listing_id
        WHERE cl.claimant_id = ?
        ORDER BY cl.created_at DESC, cl.id DESC
    `, [userId]);
    return mapRows(results);
}

exports.findCompletedForUser = async (userId) => {
    const [results] = await connection.query(`
        SELECT cl.*
        FROM claims cl
        INNER JOIN listings l ON l.id = cl.listing_id
        WHERE cl.status = 'completed' AND (cl.claimant_id = ? OR l.user_id = ?)
        ORDER BY COALESCE(cl.closed_at, cl.created_at) DESC, cl.id DESC
    `, [userId, userId]);
    return mapRows(results);
}

exports.findIncomingActive = async (userId) => {
    const [results] = await connection.query(`
        SELECT cl.id, cl.listing_id, cl.claimant_id, cl.created_at, u.display_name AS claimant_name, c.name AS card_name
        FROM claims cl
        INNER JOIN listings l ON l.id = cl.listing_id
        INNER JOIN cards c ON c.id = l.card_id
        LEFT JOIN users u ON u.id = cl.claimant_id
        WHERE cl.status = 'active' AND l.user_id = ? AND cl.claimant_id <> ?
        ORDER BY cl.id
    `, [userId, userId]);
    return mapRows(results);
}

exports.countCompletedForUser = async (userId) => {
    const [[row]] = await connection.query(`
        SELECT COUNT(*) AS total
        FROM claims cl
        INNER JOIN listings l ON l.id = cl.listing_id
        WHERE cl.status = 'completed' AND (cl.claimant_id = ? OR l.user_id = ?)
    `, [userId, userId]);
    return Number(row.total);
}

exports.findActiveInvolving = async (userId, { asOwner = true } = {}, db = connection) => {
    const [results] = await db.query(`
        SELECT cl.id, cl.listing_id, l.status AS listing_status
        FROM claims cl
        INNER JOIN listings l ON l.id = cl.listing_id
        WHERE cl.status = 'active' AND (cl.claimant_id = ? ${asOwner ? 'OR l.user_id = ?' : ''})
        FOR UPDATE
    `, asOwner ? [userId, userId] : [userId]);
    return mapRows(results);
}

exports.findStale = async (days) => {
    const [results] = await connection.query(`
        ${SELECT_DETAILED}
        WHERE cl.status = 'active' AND cl.created_at < UTC_TIMESTAMP() - INTERVAL ? DAY
        ORDER BY cl.created_at ASC, cl.id ASC
    `, [days]);
    return results.map(exports.toClaim);
}

exports.create = async ({ listingId, claimantId }, db = connection) => {
    const [result] = await db.query(
        "INSERT INTO claims (listing_id, claimant_id, status) VALUES (?, ?, 'active')",
        [listingId, claimantId]
    );
    return result.insertId;
}

exports.close = async (ID, { status, cancelledBy = null }, db = connection) => {
    await db.query(
        'UPDATE claims SET status = ?, cancelled_by = ?, closed_at = UTC_TIMESTAMP() WHERE id = ?',
        [status, cancelledBy, ID]
    );
}

exports.cancelAndRelease = async ({ id, listingId }, cancelledBy, db = connection) => {
    await exports.close(id, { status: 'cancelled', cancelledBy }, db);
    await db.query("UPDATE listings SET status = 'disponible' WHERE id = ? AND status = 'reservado'", [listingId]);
}

const connection = require('../../db');
const userModel = require('./userModel');
const { mapRow, splitRow } = require('../helpers/caseHelper');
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

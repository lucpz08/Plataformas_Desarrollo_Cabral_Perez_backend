const connection = require('../../db');
const userModel = require('./userModel');
const { mapRow, splitRow } = require('../helpers/caseHelper');
const { profileColumns, ratingJoin } = require('./sqlFragments');

exports.hasPending = async (listingId, reporterId) => {
    const [results] = await connection.query(
        "SELECT id FROM reports WHERE listing_id = ? AND reporter_id = ? AND status = 'pending' LIMIT 1",
        [listingId, reporterId]
    );
    return results.length > 0;
}

exports.create = async ({ listingId, reporterId, reason, details }) => {
    const [result] = await connection.query(
        "INSERT INTO reports (listing_id, reporter_id, reason, details, status) VALUES (?, ?, ?, ?, 'pending')",
        [listingId, reporterId, reason, details]
    );
    return result.insertId;
}

exports.find = async (ID) => {
    const [results] = await connection.query('SELECT * FROM reports WHERE id = ?', [ID]);
    return mapRow(results[0]);
}

exports.findPending = async () => {
    const [results] = await connection.query(`
        SELECT rp.*, ${profileColumns('u', 'r', 'reporter')}
        FROM reports rp
        INNER JOIN users u ON u.id = rp.reporter_id
        ${ratingJoin('u', 'r')}
        WHERE rp.status = 'pending'
        ORDER BY rp.created_at ASC, rp.id ASC
    `);
    return results.map((row) => {
        const { base, nested } = splitRow(row);
        return { ...mapRow(base), reporter: userModel.toProfile(nested.reporter) };
    });
}

exports.resolveForListing = async (listingId, adminId, status, db = connection) => {
    const [result] = await db.query(`
        UPDATE reports SET status = ?, resolved_at = UTC_TIMESTAMP(), resolved_by = ?
        WHERE listing_id = ? AND status = 'pending'
    `, [status, adminId, listingId]);
    return result.affectedRows;
}

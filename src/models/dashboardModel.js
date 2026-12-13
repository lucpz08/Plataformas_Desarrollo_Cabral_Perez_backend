const connection = require('../../db');
const { mapRows } = require('../helpers/caseHelper');

exports.getSnapshot = async () => {
    const [[users], [listings], [claims], [reviews], [[verifications]], [[reports]]] = await Promise.all([
        connection.query(`
            SELECT u.id, u.username, u.display_name, u.avatar_url, u.province, u.city, u.role, u.status, u.created_at
            FROM users u
            ORDER BY u.id
        `),
        connection.query(`
            SELECT l.id, l.user_id, l.card_id, l.intent, l.price, l.status, l.province, l.created_at, c.name AS card_name
            FROM listings l
            INNER JOIN cards c ON c.id = l.card_id
            ORDER BY l.id
        `),
        connection.query('SELECT id, listing_id, claimant_id, status, closed_at, created_at FROM claims ORDER BY id'),
        connection.query('SELECT id, reviewer_id, reviewee_id, rating, created_at FROM reviews ORDER BY id'),
        connection.query("SELECT COUNT(*) AS total FROM collection_items WHERE verification = 'pending'"),
        connection.query("SELECT COUNT(DISTINCT listing_id) AS total FROM reports WHERE status = 'pending'")
    ]);
    return {
        users: mapRows(users),
        listings: mapRows(listings),
        claims: mapRows(claims),
        reviews: mapRows(reviews),
        pendingVerifications: Number(verifications.total),
        pendingReports: Number(reports.total)
    };
}

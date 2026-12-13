const connection = require('../../db');
const cardModel = require('./cardModel');
const userModel = require('./userModel');
const { mapRow, splitRow } = require('../helpers/caseHelper');
const { cardColumns, profileColumns, ratingJoin } = require('./sqlFragments');

const toReview = (row) => {
    if (!row) return null;
    const { base, nested } = splitRow(row);
    const { listingOwnerId, ...review } = mapRow(base);
    const tags = typeof review.tags === 'string' ? JSON.parse(review.tags) : review.tags;
    const result = { ...review, tags: tags ?? [] };
    if (nested.reviewer) result.reviewer = userModel.toProfile(nested.reviewer);
    if (nested.card) result.card = nested.card.id ? cardModel.toCard(nested.card) : null;
    if (listingOwnerId !== undefined) result.revieweeRole = listingOwnerId === review.revieweeId ? 'seller' : 'buyer';
    return result;
}

exports.findForReviewee = async (userId) => {
    const [results] = await connection.query(`
        SELECT rv.*, l.user_id AS listing_owner_id,
            ${profileColumns('u', 'r', 'reviewer')},
            ${cardColumns('c', 'card')}
        FROM reviews rv
        INNER JOIN users u ON u.id = rv.reviewer_id
        ${ratingJoin('u', 'r')}
        LEFT JOIN listings l ON l.id = rv.listing_id
        LEFT JOIN cards c ON c.id = l.card_id
        WHERE rv.reviewee_id = ?
        ORDER BY rv.created_at DESC, rv.id DESC
    `, [userId]);
    return results.map(toReview);
}

exports.findByClaimAndReviewer = async (claimId, reviewerId) => {
    const [results] = await connection.query('SELECT * FROM reviews WHERE claim_id = ? AND reviewer_id = ?', [claimId, reviewerId]);
    return toReview(results[0]);
}

exports.find = async (ID) => {
    const [results] = await connection.query('SELECT * FROM reviews WHERE id = ?', [ID]);
    return toReview(results[0]);
}

exports.create = async ({ listingId, claimId, reviewerId, revieweeId, rating, tags, comment }) => {
    const [result] = await connection.query(`
        INSERT INTO reviews (listing_id, claim_id, reviewer_id, reviewee_id, rating, tags, comment)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [listingId, claimId, reviewerId, revieweeId, rating, JSON.stringify(tags), comment]);
    return result.insertId;
}

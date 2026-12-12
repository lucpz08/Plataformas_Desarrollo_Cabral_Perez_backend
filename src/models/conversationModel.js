const connection = require('../../db');

exports.findBetween = async ({ userId, peerId, listingId = null }, db = connection) => {
    const [results] = await db.query(`
        SELECT id, claim_id
        FROM conversations
        WHERE ((user_one_id = ? AND user_two_id = ?) OR (user_one_id = ? AND user_two_id = ?))
        AND listing_id <=> ?
        ORDER BY id
        LIMIT 1
        FOR UPDATE
    `, [userId, peerId, peerId, userId, listingId]);
    return results[0] ?? null;
}

exports.getOrCreate = async ({ userId, peerId, listingId = null, claimId = null }, db = connection) => {
    const existing = await exports.findBetween({ userId, peerId, listingId }, db);
    if (existing) {
        if (claimId && existing.claim_id !== claimId) {
            await db.query('UPDATE conversations SET claim_id = ? WHERE id = ?', [claimId, existing.id]);
        }
        return existing.id;
    }
    const [result] = await db.query(
        'INSERT INTO conversations (user_one_id, user_two_id, listing_id, claim_id) VALUES (?, ?, ?, ?)',
        [userId, peerId, listingId, claimId]
    );
    return result.insertId;
}

exports.addMessage = async ({ conversationId, senderId, body }, db = connection) => {
    const [result] = await db.query(
        'INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)',
        [conversationId, senderId, body]
    );
    await db.query(
        'UPDATE conversations SET last_message_at = (SELECT created_at FROM messages WHERE id = ?) WHERE id = ?',
        [result.insertId, conversationId]
    );
    return result.insertId;
}

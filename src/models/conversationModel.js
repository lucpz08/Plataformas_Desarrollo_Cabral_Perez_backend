const connection = require('../../db');
const userModel = require('./userModel');
const { mapRow, mapRows, splitRow } = require('../helpers/caseHelper');
const { profileColumns, ratingJoin } = require('./sqlFragments');

const PEER_ID = 'IF(cv.user_one_id = ?, cv.user_two_id, cv.user_one_id)';

const SELECT_FOR_USER = `
    SELECT
        cv.id, cv.user_one_id, cv.user_two_id, cv.listing_id, cv.claim_id, cv.last_message_at, cv.created_at,
        (
            SELECT COUNT(*) FROM messages um
            WHERE um.conversation_id = cv.id AND um.sender_id <> ? AND um.read_at IS NULL
        ) AS unread_count,
        lm.id AS last__id, lm.sender_id AS last__sender_id, lm.body AS last__body,
        lm.read_at AS last__read_at, lm.created_at AS last__created_at,
        ${profileColumns('u', 'r', 'peer')}
    FROM conversations cv
    INNER JOIN users u ON u.id = ${PEER_ID}
    ${ratingJoin('u', 'r')}
    LEFT JOIN messages lm ON lm.id = (
        SELECT m.id FROM messages m WHERE m.conversation_id = cv.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1
    )
    WHERE ? IN (cv.user_one_id, cv.user_two_id)
`;

const toConversation = (row) => {
    if (!row) return null;
    const { base, nested } = splitRow(row);
    const { userOneId, userTwoId, unreadCount, ...conversation } = mapRow(base);
    return {
        ...conversation,
        participants: [userOneId, userTwoId],
        peer: userModel.toProfile(nested.peer),
        lastMessage: nested.last?.id ? mapRow(nested.last) : null,
        unreadCount: Number(unreadCount)
    };
}

exports.findForUser = async (userId) => {
    const [results] = await connection.query(
        `${SELECT_FOR_USER} ORDER BY cv.last_message_at DESC, cv.id DESC`,
        [userId, userId, userId]
    );
    return results.map(toConversation);
}

exports.findOneForUser = async (ID, userId) => {
    const [results] = await connection.query(`${SELECT_FOR_USER} AND cv.id = ?`, [userId, userId, userId, ID]);
    return toConversation(results[0]);
}

exports.find = async (ID, db = connection) => {
    const [results] = await db.query('SELECT * FROM conversations WHERE id = ?', [ID]);
    const row = mapRow(results[0]);
    return row ? { ...row, participants: [row.userOneId, row.userTwoId] } : null;
}

exports.countUnread = async (userId) => {
    const [[row]] = await connection.query(`
        SELECT COUNT(*) AS total
        FROM messages m
        INNER JOIN conversations cv ON cv.id = m.conversation_id
        WHERE ? IN (cv.user_one_id, cv.user_two_id) AND m.sender_id <> ? AND m.read_at IS NULL
    `, [userId, userId]);
    return Number(row.total);
}

exports.getMessages = async (conversationId) => {
    const [results] = await connection.query(
        'SELECT id, conversation_id, sender_id, body, read_at, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at, id',
        [conversationId]
    );
    return mapRows(results);
}

exports.findMessage = async (ID) => {
    const [results] = await connection.query(
        'SELECT id, conversation_id, sender_id, body, read_at, created_at FROM messages WHERE id = ?',
        [ID]
    );
    return mapRow(results[0]);
}

exports.markAsRead = async (conversationId, userId) => {
    const [result] = await connection.query(
        'UPDATE messages SET read_at = UTC_TIMESTAMP() WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL',
        [conversationId, userId]
    );
    return result.affectedRows;
}

exports.findContacts = async (userId, query = '') => {
    const text = String(query).trim().toLowerCase();
    const params = [userId];
    let filter = '';
    if (text) {
        filter = 'AND (LOWER(u.display_name) LIKE ? OR LOWER(u.username) LIKE ?)';
        params.push(`%${text}%`, `%${text}%`);
    }
    const [results] = await connection.query(`
        SELECT ${profileColumns('u', 'r', 'contact')}
        FROM users u
        ${ratingJoin('u', 'r')}
        WHERE u.id <> ? AND u.status = 'activo' ${filter}
        ORDER BY u.display_name
    `, params);
    return results.map((row) => userModel.toProfile(splitRow(row).nested.contact));
}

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
        return { ID: existing.id, created: false };
    }
    const [result] = await db.query(
        'INSERT INTO conversations (user_one_id, user_two_id, listing_id, claim_id) VALUES (?, ?, ?, ?)',
        [userId, peerId, listingId, claimId]
    );
    return { ID: result.insertId, created: true };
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

const connection = require('../../db');
const bcrypt = require('bcrypt');
const { mapRow, splitRow } = require('../helpers/caseHelper');
const { profileColumns, ratingJoin } = require('./sqlFragments');

const PUBLIC_COLUMNS = `
    u.id, u.username, u.display_name, u.email, u.role, u.status, u.province, u.city, u.bio, u.avatar_url,
    u.last_login_at, u.notifications_seen_at, u.suspended_at, u.suspended_by, u.suspension_reason, u.created_at, u.updated_at,
    COALESCE(r.average, 0) AS rating_average, COALESCE(r.total, 0) AS rating_count
`;

const RATING_JOIN = `
    LEFT JOIN (
        SELECT reviewee_id, AVG(rating) AS average, COUNT(*) AS total
        FROM reviews
        GROUP BY reviewee_id
    ) r ON r.reviewee_id = u.id
`;

exports.toPublic = (row) => {
    if (!row) return null;
    const { ratingAverage, ratingCount, password, ...user } = mapRow(row);
    return { ...user, rating: { average: Number(ratingAverage), count: Number(ratingCount) } };
}

exports.toProfile = (row) => {
    if (!row || row.id === null) return null;
    const { ratingAverage, ratingCount, ...profile } = mapRow(row);
    return { ...profile, rating: { average: Number(ratingAverage), count: Number(ratingCount) } };
}

exports.findPublicById = async (ID) => {
    const query = `
        SELECT ${PUBLIC_COLUMNS}
        FROM users u
        ${RATING_JOIN}
        WHERE u.id = ?
    `;
    const [results] = await connection.query(query, [ID]);
    return exports.toPublic(results[0]);
}

exports.findAuthById = async (ID) => {
    const [results] = await connection.query('SELECT id, display_name, role, status, password_changed_at FROM users WHERE id = ?', [ID]);
    return mapRow(results[0]);
}

exports.findByEmail = async (email) => {
    const [results] = await connection.query('SELECT * FROM users WHERE email = ?', [email]);
    return mapRow(results[0]);
}

exports.existsUsername = async (username, exceptId = null) => {
    const [results] = await connection.query('SELECT id FROM users WHERE username = ? AND id <> ?', [username, exceptId ?? 0]);
    return results.length > 0;
}

exports.existsEmail = async (email, exceptId = null) => {
    const [results] = await connection.query('SELECT id FROM users WHERE email = ? AND id <> ?', [email, exceptId ?? 0]);
    return results.length > 0;
}

exports.create = async ({ email, password, displayName, username, province, city, role = 'coleccionista' }) => {
    const passwordHash = await bcrypt.hash(password, 10);
    const query = `
        INSERT INTO users (email, password, display_name, username, province, city, role, status, last_login_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'activo', UTC_TIMESTAMP())
    `;
    const [result] = await connection.query(query, [email, passwordHash, displayName, username, province, city, role]);
    return result.insertId;
}

exports.checkPassword = (password, passwordHash) => bcrypt.compare(password, passwordHash);

exports.touchLastLogin = async (ID) => {
    await connection.query('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [ID]);
}

exports.findProfileById = async (ID) => {
    const [results] = await connection.query(`
        SELECT u.bio, ${profileColumns('u', 'r', 'profile')}
        FROM users u
        ${ratingJoin('u', 'r')}
        WHERE u.id = ?
    `, [ID]);
    if (!results[0]) return null;
    const { base, nested } = splitRow(results[0]);
    return { ...exports.toProfile(nested.profile), bio: base.bio };
}

exports.findPasswordById = async (ID) => {
    const [results] = await connection.query('SELECT password FROM users WHERE id = ?', [ID]);
    return results[0]?.password ?? null;
}

exports.updateProfile = async (ID, { displayName, username, email, bio, province, city, avatarUrl }) => {
    await connection.query(`
        UPDATE users
        SET display_name = ?, username = ?, email = ?, bio = ?, province = ?, city = ?, avatar_url = ?
        WHERE id = ?
    `, [displayName, username, email, bio, province, city, avatarUrl, ID]);
}

exports.updatePassword = async (ID, password) => {
    const passwordHash = await bcrypt.hash(password, 10);
    await connection.query('UPDATE users SET password = ?, password_changed_at = UTC_TIMESTAMP() WHERE id = ?', [passwordHash, ID]);
}

exports.markNotificationsSeen = async (ID) => {
    await connection.query('UPDATE users SET notifications_seen_at = UTC_TIMESTAMP() WHERE id = ?', [ID]);
}

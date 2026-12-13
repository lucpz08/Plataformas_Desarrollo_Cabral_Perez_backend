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
    const [results] = await connection.query('SELECT id, display_name, role, status, token_version FROM users WHERE id = ?', [ID]);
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

exports.create = async ({ email, password, displayName, username, province, city, role = 'coleccionista' }, { loggedIn = true } = {}) => {
    const passwordHash = await bcrypt.hash(password, 10);
    const query = `
        INSERT INTO users (email, password, display_name, username, province, city, role, status, last_login_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'activo', ${loggedIn ? 'UTC_TIMESTAMP()' : 'NULL'})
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

exports.updateProfile = async (ID, { displayName, username, email, bio, province, city, avatarUrl }, db = connection) => {
    await db.query(`
        UPDATE users
        SET display_name = ?, username = ?, email = ?, bio = ?, province = ?, city = ?, avatar_url = ?
        WHERE id = ?
    `, [displayName, username, email, bio, province, city, avatarUrl, ID]);
}

exports.updatePassword = async (ID, password) => {
    const passwordHash = await bcrypt.hash(password, 10);
    await connection.query('UPDATE users SET password = ?, password_changed_at = UTC_TIMESTAMP(), token_version = token_version + 1 WHERE id = ?', [passwordHash, ID]);
}

exports.markNotificationsSeen = async (ID) => {
    await connection.query('UPDATE users SET notifications_seen_at = UTC_TIMESTAMP() WHERE id = ?', [ID]);
}

const HAS_HISTORY = `(
    EXISTS (SELECT 1 FROM listings hl WHERE hl.user_id = u.id AND hl.status = 'completado')
    OR EXISTS (SELECT 1 FROM claims hc WHERE hc.claimant_id = u.id AND hc.status = 'completed')
    OR EXISTS (SELECT 1 FROM reviews hr WHERE hr.reviewer_id = u.id OR hr.reviewee_id = u.id)
)`;

const ADMIN_SORTS = {
    recent: 'u.created_at DESC, u.id ASC',
    name: 'u.display_name ASC, u.id ASC',
    rating: 'rating_average DESC, rating_count DESC, u.id ASC',
    lastLogin: 'u.last_login_at IS NULL, u.last_login_at DESC, u.id ASC'
};

exports.listForAdmin = async ({ query = '', role = '', status = '', sort = 'recent' }) => {
    const conditions = ['1 = 1'];
    const params = [];
    const search = String(query).trim().toLowerCase();
    if (search) {
        conditions.push('(LOWER(u.display_name) LIKE ? OR LOWER(u.username) LIKE ? OR LOWER(u.email) LIKE ?)');
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (role) {
        conditions.push('u.role = ?');
        params.push(role);
    }
    if (status) {
        conditions.push('u.status = ?');
        params.push(status);
    }
    const [results] = await connection.query(`
        SELECT ${PUBLIC_COLUMNS},
            (SELECT COUNT(*) FROM listings l WHERE l.user_id = u.id AND l.status IN ('disponible', 'reservado')) AS active_listings,
            (SELECT COUNT(*) FROM collection_items ci WHERE ci.user_id = u.id) AS cards,
            ${HAS_HISTORY} AS has_history
        FROM users u
        ${RATING_JOIN}
        WHERE ${conditions.join(' AND ')}
        ORDER BY ${ADMIN_SORTS[sort] ?? ADMIN_SORTS.recent}
    `, params);
    return results.map((row) => {
        const { activeListings, cards, hasHistory, ...user } = exports.toPublic(row);
        return { ...user, activeListings: Number(activeListings), cards: Number(cards), canDelete: !hasHistory };
    });
}

exports.hasHistory = async (ID) => {
    const [[row]] = await connection.query(`SELECT ${HAS_HISTORY} AS has_history FROM users u WHERE u.id = ?`, [ID]);
    return Boolean(row?.has_history);
}

exports.getCounts = async () => {
    const [[row]] = await connection.query(`
        SELECT COUNT(*) AS total, COALESCE(SUM(status = 'activo'), 0) AS activo,
            COALESCE(SUM(status = 'suspendido'), 0) AS suspendido, COALESCE(SUM(role = 'admin'), 0) AS admin
        FROM users
    `);
    return { all: Number(row.total), activo: Number(row.activo), suspendido: Number(row.suspendido), admin: Number(row.admin) };
}

exports.countOtherActiveAdmins = async (exceptId, db = connection) => {
    const [[row]] = await db.query(
        "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND status = 'activo' AND id <> ?",
        [exceptId]
    );
    return Number(row.total);
}

exports.findForUpdate = async (ID, db) => {
    const [results] = await db.query('SELECT id, role, status, bio, avatar_url FROM users WHERE id = ? FOR UPDATE', [ID]);
    return mapRow(results[0]);
}

exports.setRole = async (ID, role, db = connection) => {
    await db.query('UPDATE users SET role = ? WHERE id = ?', [role, ID]);
}

exports.suspend = async (ID, { adminId, reason }, db = connection) => {
    await db.query(`
        UPDATE users SET status = 'suspendido', suspended_at = UTC_TIMESTAMP(), suspended_by = ?, suspension_reason = ?
        WHERE id = ?
    `, [adminId, reason, ID]);
}

exports.reactivate = async (ID) => {
    await connection.query(`
        UPDATE users SET status = 'activo', suspended_at = NULL, suspended_by = NULL, suspension_reason = NULL
        WHERE id = ?
    `, [ID]);
}

exports.remove = async (ID, db = connection) => {
    await db.query('DELETE FROM users WHERE id = ?', [ID]);
}

const claimModel = require('../models/claimModel');
const userModel = require('../models/userModel');
const { PASSWORD_MIN_LENGTH, ROLES, USER_STATUSES } = require('../helpers/constants');
const { badRequest, conflict, notFound } = require('../helpers/httpError');
const { normalizeProfile, validateProfile } = require('../helpers/profileValidation');
const { withTransaction } = require('../helpers/transaction');
const { text } = require('../helpers/validation');

const SORTS = ['recent', 'name', 'rating', 'lastLogin'];
const SUSPENSION_REASON_MIN = 10;

const validateRole = (role) => {
    if (!Object.values(ROLES).includes(role)) throw badRequest('Elegí un rol válido.', 'role');
}

const validatePassword = (password, required) => {
    if (!required && !password) return;
    if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
        throw badRequest(`Usá al menos ${PASSWORD_MIN_LENGTH} caracteres.`, 'password');
    }
}

const lockUserOrFail = async (ID, db) => {
    const user = await userModel.findForUpdate(ID, db);
    if (!user) throw notFound('La cuenta ya no existe.');
    return user;
}

const assertNotLastAdmin = async (user, message, db) => {
    if (user.role === ROLES.ADMIN && user.status === 'activo' && await userModel.countOtherActiveAdmins(user.id, db) === 0) {
        throw conflict(message);
    }
}

const assertCanChangeRole = async (user, actorId, db) => {
    if (user.id === actorId) throw badRequest('No podés cambiar tu propio rol.');
    await assertNotLastAdmin(user, 'Tiene que quedar al menos un administrador activo.', db);
}

exports.index = async (req, res) => {
    const { query = '', role = '', status = '', sort } = req.query;
    if (role && !Object.values(ROLES).includes(role)) throw badRequest('Rol inválido.', 'role');
    if (status && !USER_STATUSES.includes(status)) throw badRequest('Estado inválido.', 'status');
    const results = await userModel.listForAdmin({ query, role, status, sort: SORTS.includes(sort) ? sort : 'recent' });
    res.json({ success: true, results });
}

exports.counts = async (req, res) => {
    res.json({ success: true, result: await userModel.getCounts() });
}

exports.store = async (req, res) => {
    const body = req.body ?? {};
    const data = normalizeProfile({ ...body, bio: '', avatarUrl: '' });
    await validateProfile(null, data);
    validateRole(body.role);
    validatePassword(body.password, true);

    const ID = await userModel.create({ ...data, password: body.password, role: body.role }, { loggedIn: false });
    res.status(201).json({ success: true, message: 'Usuario creado', result: await userModel.findPublicById(ID) });
}

exports.update = async (req, res) => {
    const body = req.body ?? {};
    const ID = Number(req.params.ID);
    validateRole(body.role);
    validatePassword(body.password, false);

    await withTransaction(async (db) => {
        const user = await lockUserOrFail(ID, db);
        const data = normalizeProfile({ ...body, bio: user.bio, avatarUrl: user.avatarUrl ?? '' });
        await validateProfile(ID, data);
        if (body.role !== user.role) {
            await assertCanChangeRole(user, req.user.id, db);
            await userModel.setRole(ID, body.role, db);
        }
        await userModel.updateProfile(ID, data, db);
    });
    if (body.password) await userModel.updatePassword(ID, body.password);

    res.json({ success: true, message: 'Usuario actualizado', result: await userModel.findPublicById(ID) });
}

exports.setRole = async (req, res) => {
    const ID = Number(req.params.ID);
    const { role } = req.body ?? {};
    validateRole(role);

    await withTransaction(async (db) => {
        const user = await lockUserOrFail(ID, db);
        if (user.role === role) return;
        await assertCanChangeRole(user, req.user.id, db);
        await userModel.setRole(ID, role, db);
    });
    res.json({ success: true, message: 'Rol actualizado', result: await userModel.findPublicById(ID) });
}

exports.suspend = async (req, res) => {
    const ID = Number(req.params.ID);
    const reason = text(req.body?.reason);
    if (ID === req.user.id) throw badRequest('No podés suspender tu propia cuenta.');
    if (reason.length < SUSPENSION_REASON_MIN) {
        throw badRequest(`Explicá el motivo (al menos ${SUSPENSION_REASON_MIN} caracteres).`, 'reason');
    }

    const cancelledClaims = await withTransaction(async (db) => {
        const user = await lockUserOrFail(ID, db);
        if (user.status === 'suspendido') throw conflict('La cuenta ya está suspendida.');
        await assertNotLastAdmin(user, 'No podés suspender al último administrador activo.', db);

        const claims = await claimModel.findActiveInvolving(ID, {}, db);
        for (const claim of claims) await claimModel.cancelAndRelease(claim, req.user.id, db);
        await userModel.suspend(ID, { adminId: req.user.id, reason }, db);
        return claims.length;
    });

    res.json({
        success: true,
        message: 'Cuenta suspendida',
        result: { user: await userModel.findPublicById(ID), cancelledClaims }
    });
}

exports.reactivate = async (req, res) => {
    const user = await userModel.findPublicById(req.params.ID);
    if (!user) throw notFound('La cuenta ya no existe.');
    if (user.status === 'activo') throw conflict('La cuenta ya está activa.');
    await userModel.reactivate(user.id);
    res.json({ success: true, message: 'Cuenta reactivada', result: await userModel.findPublicById(user.id) });
}

exports.destroy = async (req, res) => {
    const ID = Number(req.params.ID);
    if (ID === req.user.id) throw badRequest('No podés eliminar tu propia cuenta.');

    await withTransaction(async (db) => {
        const user = await lockUserOrFail(ID, db);
        await assertNotLastAdmin(user, 'No podés eliminar al último administrador activo.', db);
        if (await userModel.hasHistory(ID)) {
            throw conflict('Tiene transacciones o reseñas registradas. Suspendé la cuenta en lugar de eliminarla.');
        }
        const claims = await claimModel.findActiveInvolving(ID, { asOwner: false }, db);
        for (const claim of claims) await claimModel.cancelAndRelease(claim, null, db);
        await userModel.remove(ID, db);
    });

    res.json({ success: true, message: 'Usuario eliminado' });
}

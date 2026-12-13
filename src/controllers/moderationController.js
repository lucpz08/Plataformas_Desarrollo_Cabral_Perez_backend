const claimModel = require('../models/claimModel');
const collectionModel = require('../models/collectionModel');
const listingModel = require('../models/listingModel');
const reportModel = require('../models/reportModel');
const { MODERATION_REASON_MIN_LENGTH, OPEN_LISTING_STATUSES, STALE_RESERVATION_DAYS } = require('../helpers/constants');
const { badRequest, conflict, forbidden, notFound } = require('../helpers/httpError');
const { withTransaction } = require('../helpers/transaction');
const { text } = require('../helpers/validation');

const DAY_MS = 86400000;
const RESOLVED_LIMIT = 8;
const PRICE_HIGH_RATIO = 1.8;
const PRICE_LOW_RATIO = 0.4;

const requireReason = (value) => {
    const reason = text(value);
    if (reason.length < MODERATION_REASON_MIN_LENGTH) {
        throw badRequest(`Explicá el motivo (al menos ${MODERATION_REASON_MIN_LENGTH} caracteres).`, 'reason');
    }
    return reason;
}

const getPriceFlag = (listing) => {
    const reference = listing.card?.referencePrice;
    if (listing.intent !== 'vender' || !listing.price || !reference) return null;
    const ratio = listing.price / reference;
    if (ratio >= PRICE_HIGH_RATIO) return { type: 'high', ratio };
    if (ratio <= PRICE_LOW_RATIO) return { type: 'low', ratio };
    return null;
}

const buildReviewList = async () => {
    const [listings, pendingReports] = await Promise.all([listingModel.findOpenForModeration(), reportModel.findPending()]);
    return listings
        .map((listing) => {
            const priceFlag = getPriceFlag(listing);
            const reportCount = pendingReports.filter((report) => report.listingId === listing.id).length;
            const flags = [
                priceFlag && { key: 'price', label: priceFlag.type === 'high' ? 'Precio muy alto' : 'Precio muy bajo', ratio: priceFlag.ratio },
                reportCount > 0 && { key: 'reports', label: `${reportCount} denuncia${reportCount > 1 ? 's' : ''}` },
                listing.seller?.status !== 'activo' && { key: 'seller', label: 'Vendedor suspendido' }
            ].filter(Boolean);
            return { ...listing, flags };
        })
        .sort((a, b) => b.flags.length - a.flags.length || new Date(b.createdAt) - new Date(a.createdAt));
}

const buildStaleList = async () => {
    const now = Date.now();
    const claims = await claimModel.findStale(STALE_RESERVATION_DAYS);
    const listings = await listingModel.findDetailedByIds([...new Set(claims.map((claim) => claim.listingId))]);
    return claims
        .map((claim) => ({
            ...claim,
            days: Math.floor((now - new Date(claim.createdAt).getTime()) / DAY_MS),
            listing: listings.find((listing) => listing.id === claim.listingId) ?? null
        }))
        .filter((claim) => claim.listing)
        .sort((a, b) => b.days - a.days);
}

const resolveVerification = async (ID, adminId, fields) => withTransaction(async (db) => {
    const item = await collectionModel.findForUpdate(ID, db);
    if (!item) throw notFound('La carta ya no está en el álbum del usuario.');
    if (item.verification !== 'pending') throw conflict('Esta verificación ya fue resuelta.');
    if (item.userId === adminId) throw forbidden('No podés verificar cartas de tu propio álbum.');
    await collectionModel.resolveVerification(ID, { ...fields, adminId }, db);
});

exports.counts = async (req, res) => {
    const [verifications, reports, reviewList, stale] = await Promise.all([
        collectionModel.countPendingVerifications(),
        reportModel.findPending(),
        buildReviewList(),
        buildStaleList()
    ]);
    res.json({
        success: true,
        result: {
            verifications,
            reports: new Set(reports.map((report) => report.listingId)).size,
            flagged: reviewList.filter((listing) => listing.flags.length > 0).length,
            staleReservations: stale.length
        }
    });
}

exports.verifications = async (req, res) => {
    const [pending, resolved] = await Promise.all([
        collectionModel.findPendingVerifications(),
        collectionModel.findResolvedVerifications(RESOLVED_LIMIT)
    ]);
    res.json({ success: true, result: { pending, resolved } });
}

exports.approveVerification = async (req, res) => {
    await resolveVerification(req.params.ID, req.user.id, { status: 'verified', note: null });
    res.json({ success: true, message: 'Carta verificada', result: await collectionModel.find(req.params.ID) });
}

exports.rejectVerification = async (req, res) => {
    const note = requireReason(req.body?.note);
    await resolveVerification(req.params.ID, req.user.id, { status: 'rejected', note });
    res.json({ success: true, message: 'Verificación rechazada', result: await collectionModel.find(req.params.ID) });
}

exports.reports = async (req, res) => {
    const pending = await reportModel.findPending();
    const listingIds = [...new Set(pending.map((report) => report.listingId))];
    const listings = await listingModel.findDetailedByIds(listingIds);
    const results = listingIds
        .map((listingId) => ({
            listing: listings.find((listing) => listing.id === listingId) ?? null,
            reports: pending.filter((report) => report.listingId === listingId)
        }))
        .filter((group) => group.listing)
        .sort((a, b) => b.reports.length - a.reports.length || new Date(a.reports[0].createdAt) - new Date(b.reports[0].createdAt));
    res.json({ success: true, results });
}

exports.dismissReports = async (req, res) => {
    const count = await reportModel.resolveForListing(req.params.ID, req.user.id, 'dismissed');
    if (count === 0) throw conflict('No hay denuncias pendientes para esta publicación.');
    res.json({ success: true, message: 'Denuncias descartadas', result: { dismissed: count } });
}

exports.takeDown = async (req, res) => {
    const reason = requireReason(req.body?.reason);
    const result = await withTransaction(async (db) => {
        const listing = await listingModel.find(req.params.ID, db, true);
        if (!listing) throw notFound('La publicación ya no existe.');
        if (!OPEN_LISTING_STATUSES.includes(listing.status)) throw conflict('La publicación ya no está activa.');

        const activeClaim = await claimModel.findActiveForListing(listing.id, db);
        if (activeClaim) await claimModel.close(activeClaim.id, { status: 'cancelled', cancelledBy: req.user.id }, db);
        await listingModel.takeDown(listing.id, { adminId: req.user.id, reason }, db);
        const resolvedReports = await reportModel.resolveForListing(listing.id, req.user.id, 'actioned', db);
        return { resolvedReports, cancelledClaim: Boolean(activeClaim) };
    });
    res.json({ success: true, message: 'Publicación dada de baja', result });
}

exports.listings = async (req, res) => {
    const search = text(req.query.query).toLowerCase();
    const onlyFlagged = req.query.flagged === '1' || req.query.flagged === 'true';
    const results = (await buildReviewList()).filter((listing) =>
        (!onlyFlagged || listing.flags.length > 0) &&
        (!search || listing.card.name.toLowerCase().includes(search) || listing.seller?.displayName.toLowerCase().includes(search))
    );
    res.json({ success: true, results });
}

exports.staleReservations = async (req, res) => {
    res.json({ success: true, results: await buildStaleList() });
}

exports.releaseReservation = async (req, res) => {
    await withTransaction(async (db) => {
        const claim = await claimModel.find(req.params.ID, db, true);
        if (!claim || claim.status !== 'active') throw conflict('La reserva ya no está activa.');
        await claimModel.cancelAndRelease(claim, req.user.id, db);
    });
    res.json({ success: true, message: 'Reserva liberada' });
}

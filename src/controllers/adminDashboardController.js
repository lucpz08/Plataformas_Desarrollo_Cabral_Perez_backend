const dashboardModel = require('../models/dashboardModel');
const { ROLES, STALE_RESERVATION_DAYS } = require('../helpers/constants');

const DAY_MS = 86400000;
const WEEKS = 8;
const TOP_PROVINCES = 6;
const ACTIVITY_LIMIT = 8;
const INTENT_LABELS = { vender: 'Vender', cambiar: 'Cambiar', busco: 'Busco' };

const weekLabel = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' });
const toTime = (value) => new Date(value).getTime();

const startOfWeek = (date) => {
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const offset = (day.getDay() + 6) % 7;
    return new Date(day.getTime() - offset * DAY_MS);
}

const buildWeeklySeries = (dates, now) => {
    const currentWeek = startOfWeek(now);
    return Array.from({ length: WEEKS }, (_, index) => {
        const start = new Date(currentWeek.getTime() - (WEEKS - 1 - index) * 7 * DAY_MS);
        const end = new Date(start.getTime() + 7 * DAY_MS);
        return {
            key: start.toISOString(),
            label: weekLabel.format(start),
            value: dates.filter((date) => date >= start && date < end).length,
            current: index === WEEKS - 1
        };
    });
}

const groupProvinces = (listings) => {
    const counts = new Map();
    listings.forEach((listing) => {
        const province = listing.province ?? 'Sin provincia';
        counts.set(province, (counts.get(province) ?? 0) + 1);
    });
    const sorted = [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    if (sorted.length <= TOP_PROVINCES) return sorted;
    const rest = sorted.slice(TOP_PROVINCES - 1);
    return [
        ...sorted.slice(0, TOP_PROVINCES - 1),
        { label: `Otras (${rest.length})`, value: rest.reduce((sum, item) => sum + item.value, 0) }
    ];
}

const getRating = (reviews, userId) => {
    const received = reviews.filter((review) => review.revieweeId === userId);
    if (received.length === 0) return { average: 0, count: 0 };
    return { average: received.reduce((sum, review) => sum + review.rating, 0) / received.length, count: received.length };
}

const buildActivity = ({ users, listings, claims, reviews }) => {
    const userName = (id) => users.find((user) => user.id === id)?.displayName ?? 'Usuario eliminado';
    const cardName = (listingId) => listings.find((listing) => listing.id === listingId)?.cardName ?? 'una carta';

    return [
        ...users.map((user) => ({
            id: `u-${user.id}`,
            type: 'user',
            at: user.createdAt,
            text: `${user.displayName} creó su cuenta`,
            to: `/usuarios/${user.id}`
        })),
        ...listings.map((listing) => ({
            id: `l-${listing.id}`,
            type: 'listing',
            at: listing.createdAt,
            text: `${userName(listing.userId)} publicó ${listing.cardName}`,
            to: `/explorar/${listing.id}`
        })),
        ...claims.map((claim) => ({
            id: `c-${claim.id}`,
            type: claim.status === 'completed' ? 'completed' : 'claim',
            at: claim.closedAt && claim.status === 'completed' ? claim.closedAt : claim.createdAt,
            text: claim.status === 'completed'
                ? `Se completó la transacción de ${cardName(claim.listingId)}`
                : `${userName(claim.claimantId)} reservó ${cardName(claim.listingId)}`,
            to: `/explorar/${claim.listingId}`
        })),
        ...reviews.map((review) => ({
            id: `r-${review.id}`,
            type: 'review',
            at: review.createdAt,
            text: `${userName(review.reviewerId)} calificó a ${userName(review.revieweeId)} con ${review.rating}★`,
            to: `/usuarios/${review.revieweeId}`
        }))
    ]
        .sort((a, b) => toTime(b.at) - toTime(a.at))
        .slice(0, ACTIVITY_LIMIT);
}

exports.show = async (req, res) => {
    const now = new Date();
    const { users, listings, claims, reviews, pendingVerifications, pendingReports } = await dashboardModel.getSnapshot();
    const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
    const available = listings.filter((listing) => listing.status === 'disponible');
    const completedClaims = claims.filter((claim) => claim.status === 'completed');
    const activeClaims = claims.filter((claim) => claim.status === 'active');
    const ownerOf = (listingId) => listings.find((listing) => listing.id === listingId);

    const volume = completedClaims.reduce((sum, claim) => {
        const listing = ownerOf(claim.listingId);
        return listing?.intent === 'vender' && listing.price ? sum + listing.price : sum;
    }, 0);

    res.json({
        success: true,
        result: {
            kpis: {
                activeUsers: users.filter((user) => user.status === 'activo').length,
                newUsers: users.filter((user) => new Date(user.createdAt) >= monthAgo).length,
                availableListings: available.length,
                reservedListings: listings.filter((listing) => listing.status === 'reservado').length,
                completedTransactions: completedClaims.length,
                volume,
                pendingVerifications,
                averageRating: reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0,
                reviewCount: reviews.length
            },
            weeklyListings: buildWeeklySeries(listings.map((listing) => new Date(listing.createdAt)), now),
            intentMix: Object.entries(INTENT_LABELS).map(([key, label]) => ({
                key,
                label,
                value: available.filter((listing) => listing.intent === key).length
            })),
            provinces: groupProvinces(available),
            attention: {
                pendingVerifications,
                suspendedUsers: users.filter((user) => user.status === 'suspendido').length,
                pendingReports,
                staleReservations: activeClaims.filter((claim) => now.getTime() - toTime(claim.createdAt) > STALE_RESERVATION_DAYS * DAY_MS).length
            },
            topCollectors: users
                .filter((user) => user.role !== ROLES.ADMIN && user.status === 'activo')
                .map((user) => ({
                    user,
                    rating: getRating(reviews, user.id),
                    transactions: completedClaims.filter((claim) => claim.claimantId === user.id || ownerOf(claim.listingId)?.userId === user.id).length,
                    activeListings: available.filter((listing) => listing.userId === user.id).length
                }))
                .sort((a, b) => b.transactions - a.transactions || b.rating.average - a.rating.average)
                .slice(0, 5),
            activity: buildActivity({ users, listings, claims, reviews })
        }
    });
}

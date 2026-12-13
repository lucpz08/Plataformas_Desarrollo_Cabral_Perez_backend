const claimModel = require('../models/claimModel');
const conversationModel = require('../models/conversationModel');
const feedbackModel = require('../models/feedbackModel');
const matchModel = require('../models/matchModel');
const userModel = require('../models/userModel');

const MAX_ITEMS = 12;

const toTime = (value) => (value ? new Date(value).getTime() : 0);

const buildNotifications = async (userId) => {
    const [wantedMatches, demandMatches, incomingClaims, pendingReviews, conversations] = await Promise.all([
        matchModel.getWantedMatches(userId),
        matchModel.getDemandMatches(userId),
        claimModel.findIncomingActive(userId),
        feedbackModel.findPendingForUser(userId),
        conversationModel.findForUser(userId)
    ]);

    const matches = wantedMatches.flatMap(({ card, offers }) => offers.map((offer) => ({
        id: `match-${offer.id}`,
        type: 'match',
        at: offer.createdAt,
        title: `Publicaron ${card.name}, que estás buscando`,
        body: `${offer.seller.displayName} · ${offer.withinBudget === false ? 'arriba de tu presupuesto' : offer.intent === 'cambiar' ? 'para cambio' : 'dentro de tu presupuesto'}`,
        to: `/explorar/${offer.id}`
    })));

    const demand = demandMatches.flatMap(({ card, requests }) => requests.map((request) => ({
        id: `demand-${request.id}`,
        type: 'demand',
        at: request.createdAt,
        title: `${request.seller.displayName} busca tu ${card.name}`,
        body: 'Tenés esta carta en tu álbum',
        to: `/explorar/${request.id}`
    })));

    const reservations = incomingClaims.map((claim) => ({
        id: `claim-${claim.id}`,
        type: 'claim',
        at: claim.createdAt,
        title: `${claim.claimantName ?? 'Alguien'} reservó tu ${claim.cardName ?? 'carta'}`,
        body: 'Coordiná por chat',
        to: `/explorar/${claim.listingId}`
    }));

    const reviews = pendingReviews.map((pending) => ({
        id: `review-${pending.claim.id}`,
        type: 'review',
        at: pending.claim.closedAt ?? pending.claim.createdAt,
        title: `Calificá a ${pending.counterpart.displayName}`,
        body: `Por ${pending.listing.card.name}`,
        to: `/explorar/${pending.listing.id}`
    }));

    const unread = conversations
        .filter((conversation) => conversation.unreadCount > 0)
        .map((conversation) => ({
            id: `chat-${conversation.id}`,
            type: 'message',
            at: conversation.lastMessageAt,
            title: `${conversation.peer.displayName} te escribió`,
            body: conversation.lastMessage?.body ?? '',
            to: `/chats/${conversation.id}`
        }));

    return [...matches, ...demand, ...reservations, ...reviews, ...unread]
        .sort((a, b) => toTime(b.at) - toTime(a.at))
        .slice(0, MAX_ITEMS);
}

exports.index = async (req, res) => {
    const [notifications, user] = await Promise.all([
        buildNotifications(req.user.id),
        userModel.findPublicById(req.user.id)
    ]);
    const seenAt = toTime(user.notificationsSeenAt);
    const results = notifications.map((notification) => ({ ...notification, unread: toTime(notification.at) > seenAt }));
    res.json({ success: true, results, unreadCount: results.filter((notification) => notification.unread).length });
}

exports.markSeen = async (req, res) => {
    await userModel.markNotificationsSeen(req.user.id);
    res.json({ success: true, message: 'Notificaciones marcadas como vistas' });
}

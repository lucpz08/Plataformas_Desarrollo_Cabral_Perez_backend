const collectionModel = require('./collectionModel');
const listingModel = require('./listingModel');

const OFFER_INTENTS = ['vender', 'cambiar'];

const fitsBudget = (offer, maxPrice) => {
    if (offer.intent !== 'vender' || offer.price === null || maxPrice === null) return null;
    return offer.price <= maxPrice;
}

exports.getWantedMatches = async (userId) => {
    const available = await listingModel.search({});
    return available
        .filter((listing) => listing.userId === userId && listing.intent === 'busco')
        .map((wanted) => {
            const offers = available
                .filter((offer) => offer.cardId === wanted.cardId && offer.userId !== userId && OFFER_INTENTS.includes(offer.intent))
                .map((offer) => ({ ...offer, withinBudget: fitsBudget(offer, wanted.price) }))
                .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
            return { wanted, card: wanted.card, offers };
        })
        .filter((match) => match.offers.length > 0);
}

exports.getDemandMatches = async (userId) => {
    const [owned, wanted] = await Promise.all([
        collectionModel.findByUser(userId),
        listingModel.search({ intent: 'busco' })
    ]);
    const requests = wanted.filter((listing) => listing.userId !== userId);
    return owned
        .filter((item) => item.card)
        .map(({ notes, ...item }) => ({
            item,
            card: item.card,
            requests: requests
                .filter((request) => request.cardId === item.cardId)
                .sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
        }))
        .filter((match) => match.requests.length > 0);
}

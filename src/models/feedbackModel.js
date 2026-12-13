const claimModel = require('./claimModel');
const listingModel = require('./listingModel');
const reviewModel = require('./reviewModel');
const userModel = require('./userModel');

exports.describe = async (claim, userId) => {
    if (!claim || claim.status !== 'completed') return null;
    const listing = await listingModel.findDetailed(claim.listingId);
    if (!listing) return null;

    const sellerId = listing.userId;
    const buyerId = claim.claimantId;
    if (userId !== sellerId && userId !== buyerId) return null;

    const counterpartId = userId === sellerId ? buyerId : sellerId;
    const [counterpart, myReview, theirReview] = await Promise.all([
        userModel.findProfileById(counterpartId),
        reviewModel.findByClaimAndReviewer(claim.id, userId),
        reviewModel.findByClaimAndReviewer(claim.id, counterpartId)
    ]);
    return { claim, listing, role: userId === sellerId ? 'seller' : 'buyer', counterpart, myReview, theirReview };
}

exports.findPendingForUser = async (userId) => {
    const claims = await claimModel.findCompletedForUser(userId);
    const contexts = await Promise.all(claims.map((claim) => exports.describe(claim, userId)));
    return contexts.filter((context) => context && context.counterpart && !context.myReview);
}

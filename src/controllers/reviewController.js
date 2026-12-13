const claimModel = require('../models/claimModel');
const feedbackModel = require('../models/feedbackModel');
const reviewModel = require('../models/reviewModel');
const { REVIEW_COMMENT_MAX_LENGTH, REVIEW_LOW_RATING_MIN_COMMENT, REVIEW_TAGS } = require('../helpers/constants');
const { badRequest, conflict, forbidden, notFound } = require('../helpers/httpError');
const { text } = require('../helpers/validation');

const validateReview = ({ rating, comment }) => {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw badRequest('Elegí de 1 a 5 estrellas.', 'rating');
    if (comment.length > REVIEW_COMMENT_MAX_LENGTH) throw badRequest(`Máximo ${REVIEW_COMMENT_MAX_LENGTH} caracteres.`, 'comment');
    if (rating <= 2 && comment.length < REVIEW_LOW_RATING_MIN_COMMENT) {
        throw badRequest(`Contanos qué pasó (al menos ${REVIEW_LOW_RATING_MIN_COMMENT} caracteres) para que la reseña sea útil.`, 'comment');
    }
}

exports.pending = async (req, res) => {
    res.json({ success: true, results: await feedbackModel.findPendingForUser(req.user.id) });
}

exports.feedback = async (req, res) => {
    const claim = await claimModel.find(req.params.ID);
    if (!claim) throw notFound('La reserva no existe.');
    res.json({ success: true, result: await feedbackModel.describe(claim, req.user.id) });
}

exports.store = async (req, res) => {
    const userId = req.user.id;
    const claim = await claimModel.find(req.params.ID);
    if (!claim) throw notFound('La reserva no existe.');

    const context = await feedbackModel.describe(claim, userId);
    if (!context) throw forbidden('Solo podés calificar transacciones completadas en las que participaste.');
    if (context.myReview) throw conflict('Ya calificaste esta transacción.');
    if (!context.counterpart) throw conflict('La otra cuenta ya no existe.');

    const body = req.body ?? {};
    const rating = Number(body.rating);
    const comment = text(body.comment);
    validateReview({ rating, comment });
    const tags = [...new Set(Array.isArray(body.tags) ? body.tags : [])].filter((tag) => REVIEW_TAGS.includes(tag));

    let ID;
    try {
        ID = await reviewModel.create({
            listingId: context.listing.id,
            claimId: claim.id,
            reviewerId: userId,
            revieweeId: context.counterpart.id,
            rating,
            tags,
            comment
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') throw conflict('Ya calificaste esta transacción.');
        throw error;
    }

    res.status(201).json({ success: true, message: '¡Gracias por tu reseña!', result: await reviewModel.find(ID) });
}

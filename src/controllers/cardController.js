const cardModel = require('../models/cardModel');
const { notFound } = require('../helpers/httpError');

exports.index = async (req, res) => {
    const { query, setId, type, withMarket } = req.query;
    const cards = await cardModel.search({ query, setId, type });
    if (withMarket !== '1' && withMarket !== 'true') return res.json({ success: true, results: cards });

    const markets = await cardModel.getMarketSummaries(cards.map((card) => card.id));
    res.json({ success: true, results: cards.map((card) => ({ ...card, market: markets[card.id] })) });
}

exports.sets = async (req, res) => {
    const results = await cardModel.getSets();
    res.json({ success: true, results });
}

exports.show = async (req, res) => {
    const result = await cardModel.find(req.params.ID);
    if (!result) throw notFound('La carta no existe o ha dejado de existir');
    res.json({ success: true, result });
}

exports.market = async (req, res) => {
    const card = await cardModel.find(req.params.ID);
    if (!card) throw notFound('La carta no existe o ha dejado de existir');
    const result = await cardModel.getMarketSummary(card.id);
    res.json({ success: true, result });
}

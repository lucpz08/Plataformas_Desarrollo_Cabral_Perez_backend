const matchModel = require('../models/matchModel');

exports.index = async (req, res) => {
    const [wanted, demand] = await Promise.all([
        matchModel.getWantedMatches(req.user.id),
        matchModel.getDemandMatches(req.user.id)
    ]);
    res.json({ success: true, result: { wanted, demand, count: wanted.length + demand.length } });
}

exports.count = async (req, res) => {
    const [wanted, demand] = await Promise.all([
        matchModel.getWantedMatches(req.user.id),
        matchModel.getDemandMatches(req.user.id)
    ]);
    res.json({ success: true, result: { total: wanted.length + demand.length } });
}

const { formatToday } = require('../helpers/dateHelper');

exports.status = (req, res) => {
    res.json({
        success: true,
        message: 'API de Riolup TCG funcionando',
        timestamp: formatToday()
    });
}

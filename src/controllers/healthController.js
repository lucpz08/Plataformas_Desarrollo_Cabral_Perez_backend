const connection = require('../../db');
const { formatToday } = require('../helpers/dateHelper');

exports.status = async (req, res) => {
    let database = 'conectada';
    try {
        await connection.query('SELECT 1');
    } catch (error) {
        database = 'sin conexión';
    }

    res.status(database === 'conectada' ? 200 : 503).json({
        success: database === 'conectada',
        message: 'API de Riolup TCG funcionando',
        database,
        timestamp: formatToday()
    });
}

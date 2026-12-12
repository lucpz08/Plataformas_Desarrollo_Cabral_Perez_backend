const connection = require('../../db');

exports.withTransaction = async (work) => {
    const db = await connection.getConnection();
    try {
        await db.beginTransaction();
        const result = await work(db);
        await db.commit();
        return result;
    } catch (error) {
        await db.rollback();
        throw error;
    } finally {
        db.release();
    }
}

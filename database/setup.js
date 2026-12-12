const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const SQL_FILE = path.join(__dirname, 'riolup_tcg.sql');

const run = async () => {
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        multipleStatements: true,
        charset: 'utf8mb4'
    });

    try {
        await connection.query("SET time_zone = '+00:00'");
        await connection.query(fs.readFileSync(SQL_FILE, 'utf8'));
        const [[{ users }]] = await connection.query('SELECT COUNT(*) AS users FROM riolup_tcg.users');
        console.log(`Base de datos riolup_tcg lista (${users} usuarios de prueba).`);
    } finally {
        await connection.end();
    }
}

run().catch((error) => {
    console.log('No se pudo crear la base de datos:', error.message);
    process.exitCode = 1;
});

const express = require('express');
const cors = require('cors');

const { notFound } = require('./src/middleware/notFound');
const { errorHandler } = require('./src/middleware/errorHandler');

const app = express();
const port = process.env.PORT || 8888;

app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use('/api', require('./src/routes/healthRoutes'));
app.use('/api', require('./src/routes/authRoutes'));
app.use('/api', require('./src/routes/cardRoutes'));
app.use('/api', require('./src/routes/adminCardRoutes'));
app.use('/api', require('./src/routes/collectionRoutes'));
app.use('/api', require('./src/routes/listingRoutes'));
app.use('/api', require('./src/routes/claimRoutes'));
app.use('/api', require('./src/routes/chatRoutes'));
app.use('/api', require('./src/routes/profileRoutes'));
app.use('/api', require('./src/routes/reviewRoutes'));
app.use('/api', require('./src/routes/matchRoutes'));
app.use('/api', require('./src/routes/notificationRoutes'));
app.use('/api', require('./src/routes/adminRoutes'));

app.use(notFound);
app.use(errorHandler);

app.listen(port, (error) => {
    if (error) {
        console.error(`No se pudo iniciar el servidor en el puerto ${port}: ${error.message}`);
        process.exit(1);
    }
    console.log('Servidor iniciado en: http://localhost:' + port);
});

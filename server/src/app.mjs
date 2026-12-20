import express from 'express';
import mongoose from 'mongoose';
import MongoStore from 'connect-mongo';
import cors from 'cors';
import session from 'express-session';
import compression from 'compression';

import { allowedOrigins, cookieOptions, sessionLifetimeSeconds, sessionName } from './config.mjs';
import userRouter from './routes/users.mjs';
import lightTypeRouter from './routes/lightType.mjs';
import lightWattsRouter from './routes/light.mjs';
import finishingGoodsHistoryRouter from './routes/finishingGoodsHistory.mjs';
import PartsHistoryRouter from './routes/PartsHistory.mjs';
import attendanceRouter, { readerRouter } from './routes/attendance.mjs';

export function createApp() {
    const app = express();

    app.set('trust proxy', 1);

    app.use(cors({ origin: allowedOrigins, credentials: true }));
    // Authenticate the office PC before parsing a compressed full-clock upload.
    app.use('/api/attendance/reader', readerRouter);
    app.use(express.json());
    app.use(compression());

    app.use(session({
        name: sessionName,
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        rolling: true,
        store: MongoStore.create({
            client: mongoose.connection.getClient(),
            dbName: mongoose.connection.name,
            collectionName: 'sessions',
            ttl: sessionLifetimeSeconds,
            // Refresh the database expiry whenever the browser cookie rolls.
            touchAfter: 0,
        }),
        cookie: { ...cookieOptions, maxAge: sessionLifetimeSeconds * 1000 },
    }));

    app.use('/api', userRouter);
    app.use('/api', lightTypeRouter);
    app.use('/api', lightWattsRouter);
    app.use('/api', finishingGoodsHistoryRouter);
    app.use('/api', PartsHistoryRouter);
    app.use('/api', attendanceRouter);

    app.use((err, _req, res, next) => {
        if (res.headersSent) return next(err);
        if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
            return res.status(400).json({ message: 'Invalid JSON request body.' });
        }
        console.error('Unhandled request error:', err?.name || 'Error');
        return res.status(500).json({ message: 'Internal server error.' });
    });

    return app;
}

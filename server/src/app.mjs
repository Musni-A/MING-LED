import express from 'express';
import mongoose from 'mongoose';
import MongoStore from 'connect-mongo';
import cors from 'cors';
import session from 'express-session';
import compression from 'compression';
import cookieParser from 'cookie-parser';

import { allowedOrigins, cookieOptions, sessionLifetimeSeconds, sessionName } from './config.mjs';
import userRouter from './routes/users.mjs';
import lightTypeRouter from './routes/lightType.mjs';
import lightWattsRouter from './routes/light.mjs';
import finishingGoodsHistoryRouter from './routes/finishingGoodsHistory.mjs';
import PartsHistoryRouter from './routes/PartsHistory.mjs';
import attendanceRouter from './routes/attendance.mjs';

export function createApp() {
    const app = express();

    app.set('trust proxy', 1);

    app.use(cors({ origin: allowedOrigins, credentials: true }));
    app.use('/api/attendance/android-sync', express.json({ limit: '1mb' }));
    app.use(express.json());
    app.use(compression());
    app.use(cookieParser());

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
    return app;
}

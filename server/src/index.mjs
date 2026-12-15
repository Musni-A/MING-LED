import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.mjs';

if (!process.env.SESSION_SECRET) throw new Error('SESSION_SECRET is required.');
if (!process.env.MONGO_URI_CLOUD) throw new Error('MONGO_URI_CLOUD is required.');
await mongoose.connect(process.env.MONGO_URI_CLOUD);
const app = createApp();
const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Server running on port ${port}`));

export default app;

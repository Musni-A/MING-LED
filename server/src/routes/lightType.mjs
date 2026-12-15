import { Router } from 'express';
import { isObjectIdOrHexString } from 'mongoose';
import { LightType } from '../mongoose/schema/lightType.mjs';
import { isAuthenticated, requireRoles } from '../middleware/auth.mjs';

const router = Router();
const catalogReadRoles = [isAuthenticated, requireRoles('Admin', 'Component-parts-SK', 'Finishing-goods-SK')];

router.post('/lightType', isAuthenticated, requireRoles('Admin'), async (req, res) => {
    try {
        const { typeName, parts } = req.body ?? {};
        if (typeof typeName !== 'string' || !typeName.trim()) {
            return res.status(400).json({ message: 'Type name is required.' });
        }
        if (parts !== undefined && !Array.isArray(parts)) {
            return res.status(400).json({ message: 'Parts must be a list of part names.' });
        }

        const sanitizedParts = (parts ?? []).map((part) => ({
            partsName: typeof part?.partsName === 'string' ? part.partsName.trim() : '',
        }));
        if (sanitizedParts.some((part) => !part.partsName)) {
            return res.status(400).json({ message: 'Every part must have a non-empty name.' });
        }

        const lightType = new LightType({
            typeName: typeName.trim(),
            parts: sanitizedParts,
        });
        const saveLight = await lightType.save();
        res.status(200).json({ Msg: 'Add success', saveLight });
    } catch (err) {
        if (err?.code === 11000) {
            return res.status(409).json({ message: 'This light type already exists.' });
        }
        if (err?.name === 'ValidationError') {
            return res.status(400).json({ message: 'Invalid light type details.' });
        }
        res.status(500).json({ message: 'Could not save the light type.' });
    }
});

router.get('/lightType', ...catalogReadRoles, async (_req, res) => {
    try {
        const lightType = await LightType.find().lean();
        res.status(200).json(lightType);
    } catch {
        res.status(500).json({ message: 'Could not load light types.' });
    }
});

router.delete('/lightType/:id', isAuthenticated, requireRoles('Admin'), async (req, res) => {
    try {
        const { id } = req.params;
        if (!isObjectIdOrHexString(id)) {
            return res.status(400).json({ message: 'Invalid light type ID.' });
        }
        const deletedType = await LightType.findByIdAndDelete(id);
        if (!deletedType) {
            return res.status(404).json({ Message: 'Light type Not found' });
        }
        res.status(200).json(deletedType);
    } catch {
        res.status(500).json({ message: 'Could not delete the light type.' });
    }
});

export default router;
